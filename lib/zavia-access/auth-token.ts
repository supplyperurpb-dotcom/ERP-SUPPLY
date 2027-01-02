import { createHash } from "node:crypto";
import { prisma } from "@/lib/db/prisma";
import { ROLES } from "@/lib/auth/constants";

// ZAVIA ACCESS — ver DISENO_SISTEMA_ZAVIA_ACCESS.md (no versionado), §6.
// Autentica las rutas /api/zavia-access/* con un token de acceso personal
// (PAT) emitido para un Usuario ADMIN puntual — independiente del login
// normal de ZAVIA (Supabase Auth), para que ZAVIA ACCESS no tenga que pedir
// usuario/contraseña en cada request y para que el token se pueda revocar
// sin tocar la contraseña del admin. El token en sí NUNCA se guarda: solo
// su sha256 (ver generarTokenAcceso más abajo y
// scripts/generar-token-zavia-access.ts).
export function hashearToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export type TokenValido = {
  tokenId: string;
  usuarioId: string;
  usuarioNombre: string;
};

// Devuelve null ante cualquier fallo (header ausente, token no encontrado,
// revocado, usuario desactivado o ya sin el rol ADMIN) — el caller siempre
// responde 401 sin distinguir el motivo exacto al cliente.
export async function validarTokenAcceso(request: Request): Promise<TokenValido | null> {
  const encabezado = request.headers.get("authorization");
  if (!encabezado?.startsWith("Bearer ")) return null;
  const token = encabezado.slice("Bearer ".length).trim();
  if (!token) return null;

  const tokenHash = hashearToken(token);
  const registro = await prisma.accesoIpToken.findUnique({
    where: { tokenHash },
    include: { usuario: { include: { asignacionesRol: { include: { rol: true } } } } },
  });

  if (!registro || registro.revocadoEn) return null;
  if (!registro.usuario.activo) return null;

  const roles = registro.usuario.asignacionesRol.map((a) => a.rol.nombre);
  if (!roles.includes(ROLES.ADMIN)) return null;

  return {
    tokenId: registro.id,
    usuarioId: registro.usuario.id,
    usuarioNombre: `${registro.usuario.nombres} ${registro.usuario.apellidos}`,
  };
}
