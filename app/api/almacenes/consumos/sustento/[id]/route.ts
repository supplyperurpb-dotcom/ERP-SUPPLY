import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { obtenerUrlFirmadaArchivo } from "@/lib/storage";

// Descarga UN sustento de los varios que puede tener un consumo de almacén
// (ver ConsumoAlmacenSustento) — distinto de /api/almacenes/consumos/[id]/
// foto, que sigue sirviendo la foto de evidencia única (se incrusta en el
// PDF del consumo).
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const sustento = await prisma.consumoAlmacenSustento.findUnique({ where: { id }, select: { archivo: true } });
  if (!sustento) {
    return NextResponse.json({ error: "Este sustento ya no existe." }, { status: 404 });
  }

  const url = await obtenerUrlFirmadaArchivo(sustento.archivo);
  return NextResponse.redirect(url);
}
