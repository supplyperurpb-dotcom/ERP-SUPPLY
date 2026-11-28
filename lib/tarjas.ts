import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { getUsuarioActual } from "@/lib/auth/session";
import { numeroTarjaDesdePallet } from "@/lib/utils";

type Db = PrismaClient | Prisma.TransactionClient;

// Genera la tarja de un pallet (de Materia Prima o Industrial) apenas
// queda CERRADO — pedido explícito, 2026-11-28: ya no hace falta el botón
// manual "Generar tarja" para esto, sea que el cierre vino del botón
// "Cerrar pallet" o automático al llegar al tope de bandejas. No-op
// silencioso si el pallet no está CERRADO, ya tiene tarja, o ya no
// existe — así se puede llamar siempre después de cualquier cambio de
// estado sin tener que repetir la condición en cada sitio.
export async function generarTarjaSiCorresponde(palletId: string, db: Db = prisma): Promise<void> {
  const pallet = await db.pallet.findUnique({ where: { id: palletId }, include: { tarja: true } });
  if (!pallet || pallet.estado !== "CERRADO" || pallet.tarja) return;

  const usuario = await getUsuarioActual();
  await db.tarja.create({
    data: { numero: numeroTarjaDesdePallet(pallet.numero, "RPB MP 26-"), palletId, creadoPorId: usuario?.id },
  });
}

export async function generarTarjaIndustrialSiCorresponde(palletId: string, db: Db = prisma): Promise<void> {
  const pallet = await db.palletIndustrial.findUnique({ where: { id: palletId }, include: { tarja: true } });
  if (!pallet || pallet.estado !== "CERRADO" || pallet.tarja) return;

  const usuario = await getUsuarioActual();
  await db.tarjaIndustrial.create({
    data: { numero: numeroTarjaDesdePallet(pallet.numero, "RPB IND 26-"), palletId, creadoPorId: usuario?.id },
  });
}
