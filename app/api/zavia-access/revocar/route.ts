import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { validarTokenAcceso } from "@/lib/zavia-access/auth-token";
import { revocarIp } from "@/lib/zavia-access/edge-config";

// ZAVIA ACCESS — ver DISENO_SISTEMA_ZAVIA_ACCESS.md (no versionado). A
// diferencia de /autorizar (que siempre usa la IP de origen de la propia
// request), revocar sí recibe la IP por body — permite revocar una IP
// remota autorizada antes aunque ya no se esté conectado desde ella. La IP
// permanente de oficina (entrada "protegida") nunca se puede revocar por
// acá — revocarIp la ignora sin lanzar error.
const cuerpoSchema = z.object({ ip: z.string().min(1) });

export async function POST(request: Request) {
  const tokenValido = await validarTokenAcceso(request);
  if (!tokenValido) {
    return NextResponse.json({ error: "Token inválido, revocado o sin permiso de administrador." }, { status: 401 });
  }

  const parsed = cuerpoSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Falta la IP a revocar en el body." }, { status: 400 });
  }
  const { ip } = parsed.data;

  const revocada = await revocarIp(ip);
  if (!revocada) {
    return NextResponse.json(
      { error: "Esa IP no estaba autorizada o está protegida (IP permanente de oficina)." },
      { status: 400 }
    );
  }

  await prisma.accesoIpEvento.create({
    data: { tokenId: tokenValido.tokenId, ip, tipo: "REVOCAR" },
  });

  return NextResponse.json({ ip, revocada: true });
}
