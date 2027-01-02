import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { validarTokenAcceso } from "@/lib/zavia-access/auth-token";
import { autorizarIp } from "@/lib/zavia-access/edge-config";

// ZAVIA ACCESS — ver DISENO_SISTEMA_ZAVIA_ACCESS.md (no versionado). Botón
// "AUTORIZAR ESTA IP" de la app Windows: siempre autoriza la IP de ORIGEN
// de esta misma request (no un valor que mande el cliente en el body) —
// así no se puede autorizar remotamente una IP arbitraria con solo tener el
// token, solo la IP desde la que de verdad se está llamando ahora mismo.
const CUATRO_HORAS_MS = 4 * 60 * 60 * 1000;

export async function POST(request: Request) {
  const tokenValido = await validarTokenAcceso(request);
  if (!tokenValido) {
    return NextResponse.json({ error: "Token inválido, revocado o sin permiso de administrador." }, { status: 401 });
  }

  const forwardedFor = request.headers.get("x-forwarded-for");
  const ip = forwardedFor?.split(",")[0]?.trim() ?? request.headers.get("x-real-ip");
  if (!ip) {
    return NextResponse.json({ error: "No se pudo determinar la IP pública de origen." }, { status: 400 });
  }

  const expiraEn = new Date(Date.now() + CUATRO_HORAS_MS);

  const resultado = await autorizarIp(ip, { expiraEn: expiraEn.toISOString() });

  // IP permanente de oficina: no se modifica nada (ni Global Config ni el
  // historial), para que quede clarísimo en la auditoría que no hubo ningún
  // cambio real — ver autorizarIp() en lib/zavia-access/edge-config.ts.
  if (resultado.yaPermanente) {
    return NextResponse.json({
      ip,
      expiraEn: null,
      yaPermanente: true,
      mensaje: "Esta IP ya tiene autorización permanente; no se modificó.",
    });
  }

  await prisma.accesoIpEvento.create({
    data: { tokenId: tokenValido.tokenId, ip, tipo: "AUTORIZAR", expiraEn },
  });

  return NextResponse.json({ ip, expiraEn: expiraEn.toISOString(), yaPermanente: false });
}
