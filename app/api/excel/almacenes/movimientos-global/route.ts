import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { calcularMovimientosGlobal, type TipoMovimientoGlobal } from "@/lib/stock-almacen";
import { fechaLocalHoy, formatDate } from "@/lib/utils";

const TIPO_LABEL: Record<TipoMovimientoGlobal, string> = {
  INGRESO: "Ingreso",
  CONSUMO: "Consumo",
  TRASLADO: "Traslado",
  DEVOLUCION: "Devolución",
};

// Mismos filtros que /logistica/almacenes/movimientos (ver filtros-movimientos.tsx):
// si la pantalla tiene un filtro activo, el Excel exporta solo esas filas —
// nunca recalcula nada aparte, reusa calcularMovimientosGlobal tal cual.
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const filtros = {
    busqueda: sp.get("busqueda") ?? undefined,
    almacenIds: sp.get("almacenIds")?.split(",") ?? undefined,
    tipo: (sp.get("tipo") as TipoMovimientoGlobal | null) ?? undefined,
    desde: sp.get("desde") ?? undefined,
    hasta: sp.get("hasta") ?? undefined,
  };

  const filas = await calcularMovimientosGlobal(filtros);

  type Fila = {
    Fecha: string;
    Tipo: string;
    "N.º": string;
    Almacén: string;
    Código: string;
    Producto: string;
    UM: string;
    Cantidad: number;
    Lote: string;
    "F. Producción": string;
    "F. Vencimiento": string;
    Campo: string;
    Módulo: string;
    Proveedor: string;
    "P. Unitario (USD)": number;
    "Valorizado (USD)": number;
  };

  const datos: Fila[] = filas.map((f) => ({
    Fecha: formatDate(f.fecha),
    Tipo: TIPO_LABEL[f.tipo],
    "N.º": f.documentoNumero,
    Almacén: f.almacen,
    Código: f.codigo,
    Producto: f.descripcion,
    UM: f.unidadMedida,
    Cantidad: f.cantidad,
    Lote: f.lote ?? "",
    "F. Producción": f.fechaProduccion ? formatDate(f.fechaProduccion) : "",
    "F. Vencimiento": f.fechaVencimiento ? formatDate(f.fechaVencimiento) : "",
    Campo: f.campo ?? "",
    Módulo: f.modulo ?? "",
    Proveedor: f.proveedorNombre ?? "",
    "P. Unitario (USD)": f.precioUnitario,
    "Valorizado (USD)": f.valorizado,
  }));

  const hoja = XLSX.utils.json_to_sheet(datos);
  hoja["!cols"] = [
    { wch: 12 }, // Fecha
    { wch: 12 }, // Tipo
    { wch: 14 }, // N.º
    { wch: 32 }, // Almacén
    { wch: 14 }, // Código
    { wch: 36 }, // Producto
    { wch: 8 }, // UM
    { wch: 12 }, // Cantidad
    { wch: 14 }, // Lote
    { wch: 14 }, // F. Producción
    { wch: 14 }, // F. Vencimiento
    { wch: 16 }, // Campo
    { wch: 16 }, // Módulo
    { wch: 32 }, // Proveedor
    { wch: 16 }, // P. Unitario
    { wch: 16 }, // Valorizado
  ];

  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hoja, "Movimientos");

  const buffer = XLSX.write(libro, { type: "buffer", bookType: "xlsx" }) as Buffer;

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="movimientos_${fechaLocalHoy()}.xlsx"`,
    },
  });
}
