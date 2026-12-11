"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { getUsuarioActual } from "@/lib/auth/session";
import { siguienteNumero, horaLocalAhora } from "@/lib/utils";
import { crearUrlSubidaFirmada } from "@/lib/storage";
import {
  medidaCombustibleSchema,
  CODIGOS_COMBUSTIBLE_MEDIBLES,
  type MedidaCombustibleInput,
} from "@/lib/validations/medida-combustible";
import { calcularGalonesPorMedida, medidaMaximaCm } from "@/lib/calculo-medida-combustible";

export type MedidaCombustibleActionState = { error?: string; success?: boolean } | undefined;

// Igual que crearUrlSubidaSustentoConsumoAction: el navegador sube el
// archivo directo a Storage con esta URL firmada, sin pasar por una Server
// Action (el payload de una foto choca con el límite de la plataforma).
export async function crearUrlSubidaSustentoMedidaCombustibleAction(
  nombreArchivo: string,
  tamano: number
): Promise<{ path?: string; token?: string; nombreArchivo?: string; error?: string }> {
  if (tamano <= 0) return { error: "Selecciona un archivo." };
  if (tamano > 50 * 1024 * 1024) return { error: "El archivo no puede superar 50 MB." };

  const usuario = await getUsuarioActual();
  if (!usuario) return { error: "Debes iniciar sesión." };

  const extension = nombreArchivo.includes(".") ? nombreArchivo.split(".").pop() : "bin";
  const ruta = `medidas-combustible/sustentos/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${extension}`;
  try {
    const { ruta: path, token } = await crearUrlSubidaFirmada(ruta);
    return { path, token, nombreArchivo };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "No se pudo preparar la subida." };
  }
}

export async function crearMedidaCombustibleAction(data: MedidaCombustibleInput): Promise<MedidaCombustibleActionState> {
  const parsed = medidaCombustibleSchema.safeParse(data);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }
  const { almacenId, skuId, fechaContabilizacion, medidaCm, sustentos } = parsed.data;

  const usuario = await getUsuarioActual();
  if (!usuario) return { error: "Debes iniciar sesión para registrar una medida." };

  const [almacen, sku] = await Promise.all([
    prisma.almacen.findUnique({ where: { id: almacenId } }),
    prisma.sku.findUnique({ where: { id: skuId } }),
  ]);
  if (!almacen || almacen.categoriaGeneral !== "COMBUSTIBLE") {
    return { error: "Selecciona un almacén de categoría Combustible." };
  }
  if (!sku || !(CODIGOS_COMBUSTIBLE_MEDIBLES as readonly string[]).includes(sku.codigo)) {
    return { error: "Selecciona un combustible válido (Diesel o Gasohol)." };
  }

  const medidaMaxima = medidaMaximaCm(sku.codigo);
  if (medidaMaxima !== null && medidaCm > medidaMaxima) {
    return { error: `La medida no puede superar la capacidad del tanque (${medidaMaxima} cm).` };
  }
  // El stock en galones se calcula siempre acá, nunca se confía en un
  // valor enviado desde el navegador (pedido explícito, 2026-12-11).
  const stockGalones = calcularGalonesPorMedida(sku.codigo, medidaCm);

  try {
    await prisma.$transaction(async (tx) => {
      const existentes = await tx.medidaCombustible.findMany({ select: { numero: true } });
      const numero = siguienteNumero(existentes.map((m) => m.numero), "MC-");

      const medida = await tx.medidaCombustible.create({
        data: {
          numero,
          almacenId,
          skuId,
          hora: horaLocalAhora(),
          fechaContabilizacion,
          medidaCm,
          stockGalones,
          creadoPorId: usuario.id,
        },
      });

      if (sustentos.length > 0) {
        await tx.medidaCombustibleSustento.createMany({
          data: sustentos.map((s, i) => ({
            medidaCombustibleId: medida.id,
            numero: i + 1,
            archivo: s.archivo,
            nombreArchivo: s.nombreArchivo,
          })),
        });
      }
    });

    revalidatePath("/logistica/almacenes/control-stock-combustible");
    return { success: true };
  } catch (e) {
    console.error("Error inesperado en crearMedidaCombustibleAction:", e);
    return { error: e instanceof Error ? e.message : "Error inesperado al registrar la medida." };
  }
}
