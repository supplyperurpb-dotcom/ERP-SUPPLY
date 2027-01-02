// Genera un token de acceso personal (PAT) para ZAVIA ACCESS — ver
// DISENO_SISTEMA_ZAVIA_ACCESS.md (no versionado), §6. El usuario indicado
// debe tener el rol ADMIN (se valida acá, pero igual se revalida en cada
// request real — si se le quita el rol ADMIN después, el token deja de
// servir sin necesidad de revocarlo a mano).
//
// El token real se imprime UNA SOLA VEZ en esta corrida y no se guarda en
// ningún lado — solo su sha256 queda en la base de datos (AccesoIpToken).
// Si se pierde, no hay forma de recuperarlo: hay que generar uno nuevo y
// revocar el viejo (ver revocarTokenZaviaAccess más abajo, o revocarlo a
// mano con un UPDATE de "revocadoEn").
//
// Se corre a mano:
//   npx tsx --env-file=.env scripts/generar-token-zavia-access.ts <email-admin> ["etiqueta opcional"]
import { randomBytes, createHash } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { ROLES } from "../lib/auth/constants";

const prisma = new PrismaClient();

async function main() {
  const [email, etiqueta] = process.argv.slice(2);
  if (!email) {
    console.error("Uso: npx tsx --env-file=.env scripts/generar-token-zavia-access.ts <email-admin> [\"etiqueta\"]");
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

  const registro = await prisma.accesoIpToken.create({
    data: { usuarioId: usuario.id, tokenHash, etiqueta: etiqueta ?? null },
  });

  console.log(`Token generado para ${usuario.nombres} ${usuario.apellidos} (${email}).`);
  console.log(`Id del registro: ${registro.id}`);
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
