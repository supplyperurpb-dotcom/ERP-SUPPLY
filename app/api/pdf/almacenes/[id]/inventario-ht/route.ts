import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { calcularReporteStock } from "@/lib/stock-almacen";
import { generarInventarioHtPdf } from "@/lib/pdf/inventario-ht-pdf";
import { fechaHoyPeru } from "@/lib/utils";

// HT = Hoja de Toma, el formato impreso para el conteo físico mensual de
// inventario (pedido explícito, 2026-12-11): mismas filas que "Stock
// actual" (calcularReporteStock, ya separadas por lote/sin-lote), con
// "Stock FIS" y "Observaciones" en blanco para llenar a mano.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const almacen = await prisma.almacen.findUnique({ where: { id }, select: { nombre: true } });
  if (!almacen) {
    return NextResponse.json({ error: "El almacén no existe." }, { status: 404 });
  }

  const filas = await calcularReporteStock(id);

  const bytes = await generarInventarioHtPdf({
    almacenNombre: almacen.nombre,
    fecha: new Date(),
    lineas: filas.map((f) => ({
      codigo: f.codigo,
      descripcion: f.descripcion,
      lote: f.lote,
      fechaProduccion: f.fechaProduccion,
      fechaVencimiento: f.fechaVencimiento,
      unidadMedida: f.unidadMedida,
      stockSistema: f.cantidad,
    })),
  });

  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="HT-${almacen.nombre.toLowerCase().replace(/\s+/g, "-")}_${fechaHoyPeru()}.pdf"`,
    },
  });
}
