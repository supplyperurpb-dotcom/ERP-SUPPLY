import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { getUsuarioActual } from "@/lib/auth/session";
import { AREAS_EMPRESA, GERENCIAS_SOLPED, AREAS_SOLPED, TIPOS_NECESIDAD, NOMBRE_SOLICITUD, type CategoriaCompraCodigo } from "@/lib/constants/compras";
import { generarSolicitudPedidoPdf } from "@/lib/pdf/solicitud-pedido-pdf";
import { codigoAprobador } from "@/lib/utils";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  // Esta ruta está excluida del matcher del middleware (ver middleware.ts:
  // "api/pdf" queda afuera, para no bloquear la descarga directa) —
  // auditoría de seguridad, 2026-12-21: exige sesión por sí misma.
  const usuario = await getUsuarioActual();
  if (!usuario) {
    return NextResponse.json({ error: "Debes iniciar sesión para acceder a este documento." }, { status: 401 });
  }

  const { id } = await params;
  const solicitud = await prisma.solicitudPedido.findUnique({
    where: { id },
    include: { items: { include: { sku: true } } },
  });

  if (!solicitud) {
    return NextResponse.json({ error: "No se encontró la solicitud de pedido." }, { status: 404 });
  }

  const [solicitante, aprobador] = await Promise.all([
    solicitud.solicitanteId ? prisma.usuario.findUnique({ where: { id: solicitud.solicitanteId } }) : null,
    solicitud.aprobadoPorId ? prisma.usuario.findUnique({ where: { id: solicitud.aprobadoPorId } }) : null,
  ]);

  const bytes = await generarSolicitudPedidoPdf({
    nombreDocumento: NOMBRE_SOLICITUD[solicitud.categoria as CategoriaCompraCodigo],
    numero: solicitud.numero,
    area: (() => {
      const gerencia = GERENCIAS_SOLPED.find((a) => a.valor === solicitud.area)?.nombre ?? solicitud.area;
      const detalle = AREAS_SOLPED.find((a) => a.valor === solicitud.areaDetalle)?.nombre ?? solicitud.areaDetalle;
      return detalle === gerencia ? gerencia : `${gerencia} — ${detalle}`;
    })(),
    fecha: solicitud.fecha,
    hora: solicitud.hora,
    fechaNecesidad: solicitud.fechaNecesidad,
    tipoNecesidad: TIPOS_NECESIDAD.find((t) => t.valor === solicitud.tipoNecesidad)?.nombre ?? solicitud.tipoNecesidad,
    solicitante: solicitante ? `${solicitante.nombres} ${solicitante.apellidos}` : "—",
    justificacion: solicitud.justificacion,
    // Las posiciones RECHAZADAS no salen en el PDF final: ya no forman
    // parte de lo que efectivamente se pide (ver EstadoItemSolicitud).
    lineas: solicitud.items
      .filter((item) => item.estado !== "RECHAZADO")
      .map((item) => ({
        codigo: item.sku.codigo,
        descripcion: item.descripcion ? `${item.sku.descripcion} — ${item.descripcion}` : item.sku.descripcion,
        cantidad: Number(item.cantidad),
        unidadMedida: item.unidadMedida,
        centroCosto: AREAS_EMPRESA.find((a) => a.valor === item.centroCosto)?.nombre ?? item.centroCosto,
        campo: item.campo,
      })),
    aprobado: solicitud.estado === "APROBADO",
    anulado: solicitud.estado === "ANULADO",
    aprobadoPorCodigo: aprobador ? codigoAprobador(aprobador.nombres, aprobador.apellidos) : null,
  });

  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${solicitud.numero}.pdf"`,
    },
  });
}
