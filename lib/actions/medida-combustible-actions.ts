"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { getUsuarioActual } from "@/lib/auth/session";
import { siguienteNumero, horaLocalAhora } from "@/lib/utils";
import { medidaCombustibleSchema } from "@/lib/validations/medida-combustible";

export type MedidaCombustibleActionState = { error?: string; success?: boolean } | undefined;

export async function crearMedidaCombustibleAction(
  _prevState: MedidaCombustibleActionState,
  formData: FormData
): Promise<MedidaCombustibleActionState> {
  const parsed = medidaCombustibleSchema.safeParse({
    almacenId: formData.get("almacenId"),
    tipoCombustible: formData.get("tipoCombustible"),
    fechaContabilizacion: formData.get("fechaContabilizacion"),
    medidaCm: formData.get("medidaCm"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }

  const usuario = await getUsuarioActual();
  if (!usuario) return { error: "Debes iniciar sesión para registrar una medida." };

  const almacen = await prisma.almacen.findUnique({ where: { id: parsed.data.almacenId } });
  if (!almacen || almacen.categoriaGeneral !== "COMBUSTIBLE") {
    return { error: "Selecciona un almacén de categoría Combustible." };
  }

  try {
    const existentes = await prisma.medidaCombustible.findMany({ select: { numero: true } });
    const numero = siguienteNumero(existentes.map((m) => m.numero), "MC-");

    await prisma.medidaCombustible.create({
      data: {
        numero,
        almacenId: parsed.data.almacenId,
        tipoCombustible: parsed.data.tipoCombustible,
        hora: horaLocalAhora(),
        fechaContabilizacion: parsed.data.fechaContabilizacion,
        medidaCm: parsed.data.medidaCm,
        creadoPorId: usuario.id,
      },
    });

    revalidatePath("/logistica/almacenes/control-stock-combustible");
    return { success: true };
  } catch (e) {
    console.error("Error inesperado en crearMedidaCombustibleAction:", e);
    return { error: e instanceof Error ? e.message : "Error inesperado al registrar la medida." };
  }
}
