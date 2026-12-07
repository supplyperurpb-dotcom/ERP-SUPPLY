import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/db/prisma";
import { calcularReporteStock } from "@/lib/stock-almacen";
import { fechaLocalHoy, formatDate } from "@/lib/utils";

// Mismas columnas que /api/excel/inventario, pero acotado a UN almacén
// (ver AlmacenStockMovimientos) — sin columna Almacén, ya redundante acá.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const almacen = await prisma.almacen.findUnique({ where: { id }, select: { nombre: true } });
  if (!almacen) {
    return NextResponse.json({ error: "El almacén no existe." }, { status: 404 });
  }

  const filas = await calcularReporteStock(id);

  type Fila = {
    Código: string;
    Producto: string;
    Proveedor: string;
    Lote: string;
    "Fecha de Producción": string;
    "Fecha de Vencimiento": string;
    Cantidad: number;
    UM: string;
    "Precio Ponderado (USD)": number;
    "Valorizado (USD)": number;
  };

  const datos: Fila[] = filas.map((f) => ({
    Código: f.codigo,
    Producto: f.descripcion,
    Proveedor: f.proveedorNombre ?? "",
    Lote: f.lote ?? "",
    "Fecha de Producción": f.fechaProduccion ? formatDate(f.fechaProduccion) : "",
    "Fecha de Vencimiento": f.fechaVencimiento ? formatDate(f.fechaVencimiento) : "",
    Cantidad: f.cantidad,
    UM: f.unidadMedida,
    "Precio Ponderado (USD)": f.precioUnitarioPonderado ?? 0,
    "Valorizado (USD)": f.valorizado ?? 0,
  }));

  const hoja = XLSX.utils.json_to_sheet(datos);
  hoja["!cols"] = [
    { wch: 14 }, // Código
    { wch: 32 }, // Producto
    { wch: 26 }, // Proveedor
    { wch: 14 }, // Lote
    { wch: 16 }, // Fecha de Producción
    { wch: 16 }, // Fecha de Vencimiento
    { wch: 12 }, // Cantidad
    { wch: 8 }, // UM
    { wch: 18 }, // Precio Ponderado
    { wch: 16 }, // Valorizado
  ];

  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hoja, "Stock");

  const buffer = XLSX.write(libro, { type: "buffer", bookType: "xlsx" }) as Buffer;

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="stock-${almacen.nombre.toLowerCase().replace(/\s+/g, "-")}_${fechaLocalHoy()}.xlsx"`,
    },
  });
}
