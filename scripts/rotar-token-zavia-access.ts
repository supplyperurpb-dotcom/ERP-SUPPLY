// Rota el token de acceso de ZAVIA ACCESS para un admin: revoca TODOS sus
// tokens activos y emite uno nuevo, en una sola transacción — ver hallazgo
// §7 de la auditoría (el token actual quedó expuesto en el historial de un
// chat y debía poder rotarse sin dejar una ventana sin ningún token válido).
//
// El token viejo NUNCA se vuelve a leer ni se imprime acá (solo se conoce su
// hash, no el valor original, así que no hay nada que pudiera filtrarse); el
// nuevo se imprime UNA SOLA VEZ, igual que en generar-token-zavia-access.ts.
//
// Se corre a mano:
//   npx tsx --env-file=.env scripts/rotar-token-zavia-access.ts <email-admin> ["etiqueta nueva"]
import { randomBytes, createHash } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { ROLES } from "../lib/auth/constants";

const prisma = new PrismaClient();

async function main() {
  const [email, etiqueta] = process.argv.slice(2);
  if (!email) {
    console.error('Uso: npx tsx --env-file=.env scripts/rotar-token-zavia-access.ts <email-admin> ["etiqueta"]');
    process.exit(1);
  }

  const usuario = await prisma.usuario.findUnique({
    where: { email },
    include: { asignacionesRol: { include: { rol: true } } },
  });

  if (!usuario) {
    console.error(`No existe ningún usuario con el email "${email}".`);
    process.exit(1);
  }
  if (!usuario.activo) {
    console.error(`El usuario "${email}" está desactivado — actívalo antes de emitirle un token.`);
    process.exit(1);
  }
  const roles = usuario.asignacionesRol.map((a) => a.rol.nombre);
  if (!roles.includes(ROLES.ADMIN)) {
    console.error(`El usuario "${email}" no tiene el rol ADMIN — ZAVIA ACCESS exige ADMIN para autorizar/revocar IPs.`);
    process.exit(1);
  }

  const token = `zacc_${randomBytes(32).toString("base64url")}`;
  const tokenHash = createHash("sha256").update(token).digest("hex");

  const { tokensRevocados, registroNuevo } = await prisma.$transaction(async (tx) => {
    const activos = await tx.accesoIpToken.findMany({
      where: { usuarioId: usuario.id, revocadoEn: null },
      select: { id: true, etiqueta: true },
    });

    if (activos.length > 0) {
      await tx.accesoIpToken.updateMany({
        where: { id: { in: activos.map((t) => t.id) } },
        data: { revocadoEn: new Date() },
      });
    }

    const registroNuevo = await tx.accesoIpToken.create({
      data: { usuarioId: usuario.id, tokenHash, etiqueta: etiqueta ?? null },
    });

    return { tokensRevocados: activos, registroNuevo };
  });

  console.log(`Rotación completada para ${usuario.nombres} ${usuario.apellidos} (${email}).`);
  console.log("");
  if (tokensRevocados.length > 0) {
    console.log(`Tokens revocados (${tokensRevocados.length}):`);
    for (const t of tokensRevocados) {
      console.log(`  - id ${t.id}${t.etiqueta ? ` ("${t.etiqueta}")` : ""}`);
    }
  } else {
    console.log("No había ningún token activo previo para este usuario.");
  }
  console.log("");
  console.log(`Nuevo registro: ${registroNuevo.id}`);
  console.log("");
  console.log("Copia este token AHORA en la configuración de ZAVIA ACCESS — no se vuelve a mostrar:");
  console.log("");
  console.log(token);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
