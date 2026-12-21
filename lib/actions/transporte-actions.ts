"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { getUsuarioActual } from "@/lib/auth/session";
import { camionSchema, conductorSchema } from "@/lib/validations/transporte";

export type TransporteActionState = { error?: string; success?: boolean } | undefined;

const RUTA_TRANSPORTE = "/acopio/transporte";

// Exclusivo de ADMIN (pedido explícito, 2026-12-21, auditoría de
// seguridad): antes ninguna de estas acciones verificaba sesión ni rol
// — cualquier usuario autenticado podía crear/editar el catálogo de
// Camión/Conductor sin ninguna restricción en el servidor.
async function verificarPermisoTransporte(): Promise<{ error?: string }> {
  const usuario = await getUsuarioActual();
  if (!usuario || !usuario.roles.includes("ADMIN")) {
    return { error: "No tienes permiso para editar el catálogo de transporte." };
  }
  return {};
}

export async function crearCamionAction(
  _prevState: TransporteActionState,
  formData: FormData
): Promise<TransporteActionState> {
  const permiso = await verificarPermisoTransporte();
  if (permiso.error) return permiso;

  const parsed = camionSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }

  const existente = await prisma.camion.findUnique({ where: { placa: parsed.data.placa } });
  if (existente) {
    return { error: `Ya existe un camión con la placa ${parsed.data.placa}.` };
  }

  await prisma.camion.create({ data: parsed.data });
  revalidatePath(RUTA_TRANSPORTE);
  revalidatePath("/acopio/despacho/nuevo");
  return { success: true };
}

export async function actualizarCamionAction(
  id: string,
  _prevState: TransporteActionState,
  formData: FormData
): Promise<TransporteActionState> {
  const permiso = await verificarPermisoTransporte();
  if (permiso.error) return permiso;

  const parsed = camionSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }

  const duplicado = await prisma.camion.findUnique({ where: { placa: parsed.data.placa } });
  if (duplicado && duplicado.id !== id) {
    return { error: `Ya existe un camión con la placa ${parsed.data.placa}.` };
  }

  await prisma.camion.update({ where: { id }, data: parsed.data });
  revalidatePath(RUTA_TRANSPORTE);
  revalidatePath("/acopio/despacho/nuevo");
  return { success: true };
}

export async function toggleActivoCamionAction(id: string): Promise<TransporteActionState> {
  const permiso = await verificarPermisoTransporte();
  if (permiso.error) return permiso;

  const camion = await prisma.camion.findUnique({ where: { id } });
  if (!camion) return { error: "Ese camión ya no existe." };

  await prisma.camion.update({ where: { id }, data: { activo: !camion.activo } });
  revalidatePath(RUTA_TRANSPORTE);
  revalidatePath("/acopio/despacho/nuevo");
  return { success: true };
}

export async function crearConductorAction(
  _prevState: TransporteActionState,
  formData: FormData
): Promise<TransporteActionState> {
  const permiso = await verificarPermisoTransporte();
  if (permiso.error) return permiso;

  const parsed = conductorSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }

  await prisma.conductor.create({ data: parsed.data });
  revalidatePath(RUTA_TRANSPORTE);
  revalidatePath("/acopio/despacho/nuevo");
  return { success: true };
}

export async function actualizarConductorAction(
  id: string,
  _prevState: TransporteActionState,
  formData: FormData
): Promise<TransporteActionState> {
  const permiso = await verificarPermisoTransporte();
  if (permiso.error) return permiso;

  const parsed = conductorSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }

  await prisma.conductor.update({ where: { id }, data: parsed.data });
  revalidatePath(RUTA_TRANSPORTE);
  revalidatePath("/acopio/despacho/nuevo");
  return { success: true };
}

export async function toggleActivoConductorAction(id: string): Promise<TransporteActionState> {
  const permiso = await verificarPermisoTransporte();
  if (permiso.error) return permiso;

  const conductor = await prisma.conductor.findUnique({ where: { id } });
  if (!conductor) return { error: "Ese conductor ya no existe." };

  await prisma.conductor.update({ where: { id }, data: { activo: !conductor.activo } });
  revalidatePath(RUTA_TRANSPORTE);
  revalidatePath("/acopio/despacho/nuevo");
  return { success: true };
}
