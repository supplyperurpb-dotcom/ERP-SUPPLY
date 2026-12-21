"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { getUsuarioActual } from "@/lib/auth/session";
import {
  familiaSchema,
  subfamiliaSchema,
  grupoSchema,
  type FamiliaInput,
  type SubfamiliaInput,
  type GrupoInput,
} from "@/lib/validations/familia";

// ADMIN o GESTOR_LISTAS (acceso acotado al módulo Listas, ver
// lib/auth/constants.ts) — mismo criterio que lista-actions.ts y
// vehiculo-actions.ts. Familia/Subfamilia/Grupo vive bajo Logística >
// Listas > Categorías (auditoría de seguridad, 2026-12-21: antes
// cualquier usuario autenticado podía llamar estas acciones, sin
// verificación alguna en el servidor).
async function verificarPermisoListas(): Promise<{ error?: string }> {
  const usuario = await getUsuarioActual();
  if (!usuario || !(usuario.roles.includes("ADMIN") || usuario.roles.includes("GESTOR_LISTAS"))) {
    return { error: "No tienes permiso para editar las categorías." };
  }
  return {};
}

// Familia/Subfamilia/Grupo activos, usados tanto por el submódulo de Listas
// (todas) como por los 3 formularios de Creación de Materiales (filtrando
// por nombre, para que cada uno pida solo lo suyo). Grupo es el tercer
// nivel, debajo de Subfamilia — hoy solo tiene datos para "Suministros".
export async function obtenerFamiliasConSubfamilias(nombres?: string[]) {
  return prisma.familia.findMany({
    where: { activo: true, ...(nombres ? { nombre: { in: nombres } } : {}) },
    orderBy: { orden: "asc" },
    include: {
      subfamilias: {
        where: { activo: true },
        orderBy: { orden: "asc" },
        include: { grupos: { where: { activo: true }, orderBy: { orden: "asc" } } },
      },
    },
  });
}

export type FamiliaActionState = { error?: string; success?: boolean } | undefined;

export async function crearFamiliaAction(data: FamiliaInput): Promise<FamiliaActionState> {
  const permiso = await verificarPermisoListas();
  if (permiso.error) return permiso;

  const parsed = familiaSchema.safeParse(data);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }
  const { nombre, prefijo } = parsed.data;

  const existente = await prisma.familia.findFirst({ where: { nombre: { equals: nombre, mode: "insensitive" } } });
  if (existente) {
    return { error: `Ya existe la familia "${existente.nombre}".` };
  }

  const ultima = await prisma.familia.findFirst({ orderBy: { orden: "desc" }, select: { orden: true } });

  await prisma.familia.create({ data: { nombre, prefijo, orden: (ultima?.orden ?? -1) + 1 } });

  revalidatePath("/logistica/listas/categorias");
  return { success: true };
}

export async function crearSubfamiliaAction(data: SubfamiliaInput): Promise<FamiliaActionState> {
  const permiso = await verificarPermisoListas();
  if (permiso.error) return permiso;

  const parsed = subfamiliaSchema.safeParse(data);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }
  const { familiaId, nombre, prefijo } = parsed.data;

  const familia = await prisma.familia.findUnique({ where: { id: familiaId } });
  if (!familia) return { error: "La familia seleccionada no existe." };

  const existente = await prisma.subfamilia.findFirst({
    where: { familiaId, nombre: { equals: nombre, mode: "insensitive" } },
  });
  if (existente) {
    return { error: `"${familia.nombre}" ya tiene una subfamilia "${existente.nombre}".` };
  }

  const ultima = await prisma.subfamilia.findFirst({
    where: { familiaId },
    orderBy: { orden: "desc" },
    select: { orden: true },
  });

  await prisma.subfamilia.create({
    data: { familiaId, nombre, prefijo: prefijo || null, orden: (ultima?.orden ?? -1) + 1 },
  });

  revalidatePath("/logistica/listas/categorias");
  return { success: true };
}

export async function cambiarActivoFamiliaAction(id: string, activo: boolean): Promise<FamiliaActionState> {
  const permiso = await verificarPermisoListas();
  if (permiso.error) return permiso;

  await prisma.familia.update({ where: { id }, data: { activo } });
  revalidatePath("/logistica/listas/categorias");
  return { success: true };
}

export async function cambiarActivoSubfamiliaAction(id: string, activo: boolean): Promise<FamiliaActionState> {
  const permiso = await verificarPermisoListas();
  if (permiso.error) return permiso;

  await prisma.subfamilia.update({ where: { id }, data: { activo } });
  revalidatePath("/logistica/listas/categorias");
  return { success: true };
}

export async function crearGrupoAction(data: GrupoInput): Promise<FamiliaActionState> {
  const permiso = await verificarPermisoListas();
  if (permiso.error) return permiso;

  const parsed = grupoSchema.safeParse(data);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }
  const { subfamiliaId, nombre } = parsed.data;

  const subfamilia = await prisma.subfamilia.findUnique({ where: { id: subfamiliaId } });
  if (!subfamilia) return { error: "La subfamilia seleccionada no existe." };

  const existente = await prisma.grupo.findFirst({
    where: { subfamiliaId, nombre: { equals: nombre, mode: "insensitive" } },
  });
  if (existente) {
    return { error: `"${subfamilia.nombre}" ya tiene un grupo "${existente.nombre}".` };
  }

  const ultimo = await prisma.grupo.findFirst({
    where: { subfamiliaId },
    orderBy: { orden: "desc" },
    select: { orden: true },
  });

  await prisma.grupo.create({ data: { subfamiliaId, nombre, orden: (ultimo?.orden ?? -1) + 1 } });

  revalidatePath("/logistica/listas/categorias");
  return { success: true };
}

export async function cambiarActivoGrupoAction(id: string, activo: boolean): Promise<FamiliaActionState> {
  const permiso = await verificarPermisoListas();
  if (permiso.error) return permiso;

  await prisma.grupo.update({ where: { id }, data: { activo } });
  revalidatePath("/logistica/listas/categorias");
  return { success: true };
}
