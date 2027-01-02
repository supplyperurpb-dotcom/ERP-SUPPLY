import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { validarTokenAcceso } from "@/lib/zavia-access/auth-token";

// ZAVIA ACCESS — ver DISENO_SISTEMA_ZAVIA_ACCESS.md (no versionado).
// Historial de auditoría (quién autorizó/revocó qué IP y cuándo) para la
// pantalla de historial de la app Windows — últimos 200 eventos, de
// cualquier token/admin (no solo el del caller), porque el objetivo es
// visibilidad total de la seguridad, no solo de las propias acciones.
export async function GET(request: Request) {
  const tokenValido = await validarTokenAcceso(request);
  if (!tokenValido) {
    return NextResponse.json({ error: "Token inválido, revocado o sin permiso de administrador." }, { status: 401 });
  }

  const eventos = await prisma.accesoIpEvento.findMany({
    orderBy: { creadoEn: "desc" },
    take: 200,
    include: { token: { include: { usuario: { select: { nombres: true, apellidos: true } } } } },
  });

  return NextResponse.json({
    eventos: eventos.map((e) => ({
      id: e.id,
      ip: e.ip,
      tipo: e.tipo,
      expiraEn: e.expiraEn,
      creadoEn: e.creadoEn,
      usuario: `${e.token.usuario.nombres} ${e.token.usuario.apellidos}`,
      tokenEtiqueta: e.token.etiqueta,
    })),
  });
}
