import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { getUsuarioActual } from "@/lib/auth/session";
import { generarActaTrasladoPdf } from "@/lib/pdf/traslado-almacen-pdf";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  // Esta ruta está excluida del matcher del middleware (ver middleware.ts:
  // "api/pdf" queda afuera, para no bloquear la descarga directa) —
  // auditoría de seguridad, 2026-12-21: exige sesión por sí misma.
  const usuario = await getUsuarioActual();
  if (!usuario) {
    return NextResponse.json({ error: "Debes iniciar sesión para acceder a este documento." }, { status: 401 });
  }

  const { id } = await params;

  const traslado = await prisma.trasladoAlmacen.findUnique({
    where: { id },
    include: {
      almacenOrigen: true,
      almacenDestino: true,
      items: { include: { sku: true } },
    },
  });

  if (!traslado) {
    return NextResponse.json({ error: "No se encontró el traslado." }, { status: 404 });
  }

  const bytes = await generarActaTrasladoPdf({
    numero: traslado.numero,
    almacenOrigen: traslado.almacenOrigen.nombre,
    almacenDestino: traslado.almacenDestino.nombre,
    fecha: traslado.fecha,
    hora: traslado.hora,
    guiaRemision: traslado.guiaRemision,
    remitente: traslado.remitente,
    observaciones: traslado.observaciones,
    lineas: traslado.items.map((item) => ({
      codigo: item.sku.codigo,
      descripcion: item.sku.descripcion,
      lote: item.lote,
      cantidadTrasladada: Number(item.cantidad),
      unidadMedida: item.unidadMedida,
    })),
  });

  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="Acta-${traslado.numero}.pdf"`,
    },
  });
}
