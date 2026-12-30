import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/db/prisma";
import { calcularMovimientosAlmacen, type TipoMovimientoAlmacen } from "@/lib/stock-almacen";
import { fechaLocalHoy, formatDate } from "@/lib/utils";

// Mismas etiquetas que historial-movimientos-table.tsx.
const TIPO_LABEL: Record<TipoMovimientoAlmacen, string> = {
  INGRESO: "Ingreso",
  TRASLADO_ENTRADA: "Traslado (entrada)",
  TRASLADO_SALIDA: "Traslado (salida)",
  CONSUMO: "Consumo",
  DEVOLUCION: "Devolución",
};

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const almacen = await prisma.almacen.findUnique({ where: { id }, select: { nombre: true } });
  if (!almacen) {
    return NextResponse.json({ error: "El almacén no existe." }, { status: 404 });
  }

  const filas = await calcularMovimientosAlmacen(id);

  type Fila = {
    Fecha: string;
    Tipo: string;
    "N.º": string;
    Código: string;
    Producto: string;
    UM: string;
    Cantidad: number;
    Lote: string;
    "F. Producción": string;
    "F. Vencimiento": string;
    "Retirado por": string;
    Campo: string;
    Módulo: string;
    Proveedor: string;
    "Orden de Compra": string;
    "Guía de Remisión": string;
    "F. Recepción": string;
    "PU (USD)": number;
    "Ponderado (USD)": number | string;
    "Valorizado (USD)": number | string;
  };

  const datos: Fila[] = filas.map((f) => ({
    Fecha: formatDate(f.fecha),
    Tipo: TIPO_LABEL[f.tipo],
    "N.º": f.documentoNumero,
    Código: f.codigo,
    Producto: f.descripcion,
    UM: f.unidadMedida,
    Cantidad: f.cantidad,
    Lote: f.lote ?? "",
    "F. Producción": f.fechaProduccion ? formatDate(f.fechaProduccion) : "",
    "F. Vencimiento": f.fechaVencimiento ? formatDate(f.fechaVencimiento) : "",
    "Retirado por": f.retiradoPor ?? "",
    Campo: f.campo ?? "",
    Módulo: f.modulo ?? "",
    Proveedor: f.proveedorNombre ?? "",
    "Orden de Compra": f.ordenCompraNumero ?? "",
    "Guía de Remisión": f.guiaRemision ?? "",
    "F. Recepción": f.fechaContabilizacion ? formatDate(f.fechaContabilizacion) : "",
    "PU (USD)": f.precioUnitario,
    "Ponderado (USD)": f.precioPonderado ?? "",
    "Valorizado (USD)": f.valorizado ?? "",
  }));

  const hoja = XLSX.utils.json_to_sheet(datos);
  hoja["!cols"] = [
    { wch: 12 }, // Fecha
    { wch: 18 }, // Tipo
    { wch: 14 }, // N.º
    { wch: 14 }, // Código
    { wch: 32 }, // Producto
    { wch: 8 }, // UM
    { wch: 12 }, // Cantidad
    { wch: 14 }, // Lote
    { wch: 14 }, // F. Producción
    { wch: 14 }, // F. Vencimiento
    { wch: 20 }, // Retirado por
    { wch: 16 }, // Campo
    { wch: 16 }, // Módulo
    { wch: 28 }, // Proveedor
    { wch: 16 }, // Orden de Compra
    { wch: 18 }, // Guía de Remisión
    { wch: 14 }, // F. Recepción
    { wch: 12 }, // PU
    { wch: 14 }, // Ponderado
    { wch: 14 }, // Valorizado
  ];

  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hoja, "Movimientos");

  const buffer = XLSX.write(libro, { type: "buffer", bookType: "xlsx" }) as Buffer;

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="movimientos-${almacen.nombre.toLowerCase().replace(/\s+/g, "-")}_${fechaLocalHoy()}.xlsx"`,
    },
  });
}
