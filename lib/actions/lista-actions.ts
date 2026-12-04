"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { getUsuarioActual } from "@/lib/auth/session";
import { TIPOS_LISTA } from "@/lib/constants/listas";
import { crearListaValorSchema, renombrarListaValorSchema, type CrearListaValorInput, type RenombrarListaValorInput } from "@/lib/validations/listas";

// ADMIN o quien tenga el rol GESTOR_LISTAS (pedido explícito, 2026-12-04:
// acceso acotado a este módulo puntual, sin dar el resto de permisos de
// ADMIN — ver GESTOR_LISTAS en lib/auth/constants.ts).
async function verificarPermisoListas(): Promise<{ error?: string }> {
  const usuario = await getUsuarioActual();
  if (!usuario || !(usuario.roles.includes("ADMIN") || usuario.roles.includes("GESTOR_LISTAS"))) {
    return { error: "No tienes permiso para editar las listas." };
  }
  return {};
}

function revalidarListas(slug: string) {
  revalidatePath(`/logistica/listas/${slug}`);
  // Los formularios que consumen estas listas las leen al cargar la página.
  revalidatePath("/logistica/solicitudes-pedido/nuevo");
  revalidatePath("/logistica/ordenes-compra/nuevo");
}

export async function crearListaValorAction(data: CrearListaValorInput): Promise<{ error?: string } | undefined> {
  const permiso = await verificarPermisoListas();
  if (permiso.error) return permiso;

  const parsed = crearListaValorSchema.safeParse(data);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }

  const existente = await prisma.listaValor.findUnique({
    where: { tipo_nombre: { tipo: parsed.data.tipo, nombre: parsed.data.nombre } },
  });
  if (existente) {
    return { error: `Ya existe "${parsed.data.nombre}" en esta lista.` };
  }

  const ultimo = await prisma.listaValor.findFirst({ where: { tipo: parsed.data.tipo }, orderBy: { orden: "desc" } });

  await prisma.listaValor.create({
    data: {
      tipo: parsed.data.tipo,
      nombre: parsed.data.nombre,
      campo: parsed.data.campo || null,
      modulo: parsed.data.modulo || null,
      orden: (ultimo?.orden ?? -1) + 1,
    },
  });

  revalidarListas(TIPOS_LISTA.find((t) => t.tipo === parsed.data.tipo)!.slug);
  return undefined;
}

export async function renombrarListaValorAction(data: RenombrarListaValorInput): Promise<{ error?: string } | undefined> {
  const permiso = await verificarPermisoListas();
  if (permiso.error) return permiso;

  const parsed = renombrarListaValorSchema.safeParse(data);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }

  const valor = await prisma.listaValor.findUnique({ where: { id: parsed.data.id } });
  if (!valor) return { error: "Ese valor ya no existe." };

  const duplicado = await prisma.listaValor.findUnique({
    where: { tipo_nombre: { tipo: valor.tipo, nombre: parsed.data.nombre } },
  });
  if (duplicado && duplicado.id !== valor.id) {
    return { error: `Ya existe "${parsed.data.nombre}" en esta lista.` };
  }

  await prisma.listaValor.update({
    where: { id: valor.id },
    data: { nombre: parsed.data.nombre, campo: parsed.data.campo || null, modulo: parsed.data.modulo || null },
  });

  revalidarListas(TIPOS_LISTA.find((t) => t.tipo === valor.tipo)!.slug);
  return undefined;
}

export async function toggleActivoListaValorAction(id: string): Promise<{ error?: string } | undefined> {
  const permiso = await verificarPermisoListas();
  if (permiso.error) return permiso;

  const valor = await prisma.listaValor.findUnique({ where: { id } });
  if (!valor) return { error: "Ese valor ya no existe." };

  await prisma.listaValor.update({ where: { id }, data: { activo: !valor.activo } });

  revalidarListas(TIPOS_LISTA.find((t) => t.tipo === valor.tipo)!.slug);
  return undefined;
}

// Borrado real (no solo desactivar) — pedido explícito. A diferencia de
// otros catálogos de este ERP, un documento que usó este valor (Campo,
// Centro de costo) guarda su propio texto copiado en ese momento
// (OrdenCompraItem.campo, SolicitudPedidoItem.centroCosto, etc., todos
// String simple, no una relación a ListaValor) — así que borrar la fila
// de acá no cambia nada en los documentos ya emitidos.
export async function eliminarListaValorAction(id: string): Promise<{ error?: string } | undefined> {
  const permiso = await verificarPermisoListas();
  if (permiso.error) return permiso;

  const valor = await prisma.listaValor.findUnique({ where: { id } });
  if (!valor) return { error: "Ese valor ya no existe." };

  await prisma.listaValor.delete({ where: { id } });

  revalidarListas(TIPOS_LISTA.find((t) => t.tipo === valor.tipo)!.slug);
  return undefined;
}
