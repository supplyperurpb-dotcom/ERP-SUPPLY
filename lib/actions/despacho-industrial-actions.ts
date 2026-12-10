"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { getUsuarioActual } from "@/lib/auth/session";
import { subirArchivo } from "@/lib/storage";
import {
  despachoSchema,
  culminarDespachoSchema,
  type DespachoInput,
  type CulminarDespachoInput,
} from "@/lib/validations/despacho";
import { siguienteNumero } from "@/lib/utils";

export type DespachoIndustrialActionState = { error?: string; success?: boolean; id?: string } | undefined;

export async function crearDespachoIndustrialAction(data: DespachoInput): Promise<DespachoIndustrialActionState> {
  const parsed = despachoSchema.safeParse(data);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }

  const tarjas = await prisma.tarjaIndustrial.findMany({ where: { id: { in: parsed.data.tarjaIds } } });
  if (tarjas.length !== parsed.data.tarjaIds.length) {
    return { error: "Una de las tarjas seleccionadas ya no existe. Actualiza la página e intenta de nuevo." };
  }
  const yaDespachada = tarjas.find((t) => t.despachoId !== null);
  if (yaDespachada) {
    return {
      error: `La tarja ${yaDespachada.numero} ya fue despachada por otro despacho. Actualiza la página e intenta de nuevo.`,
    };
  }

  try {
    const usuario = await getUsuarioActual();
    const despachosExistentes = await prisma.despachoIndustrial.findMany({ select: { numero: true } });
    const numero = siguienteNumero(despachosExistentes.map((d) => d.numero), "DESPINDUSTRIAL-");

    const despachoId = await prisma.$transaction(async (tx) => {
      const despacho = await tx.despachoIndustrial.create({
        data: {
          numero,
          placaCamion: parsed.data.placaCamion,
          conductor: parsed.data.conductor,
          fechaDespacho: parsed.data.fechaDespacho,
          horaDespacho: parsed.data.horaDespacho,
          creadoPorId: usuario?.id,
        },
      });

      await tx.tarjaIndustrial.updateMany({
        where: { id: { in: parsed.data.tarjaIds } },
        data: { despachoId: despacho.id },
      });

      return despacho.id;
    });

    revalidatePath("/acopio/despacho-industrial");
    revalidatePath("/acopio/tarjas-industrial");
    return { success: true, id: despachoId };
  } catch (e) {
    console.error("Error inesperado en crearDespachoIndustrialAction:", e);
    return { error: e instanceof Error ? `Error inesperado: ${e.message}` : "Error inesperado al guardar el despacho." };
  }
}

const TIPOS_GUIA_PERMITIDOS = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/heic"];

// Sube la foto/escaneo/PDF de la guía de remisión real, para "Culminar
// proceso" en el Packing List Industrial Acopio — mismo criterio que
// subirGuiaRemisionDespachoAction en lib/actions/despacho-actions.ts.
export async function subirGuiaRemisionDespachoIndustrialAction(formData: FormData): Promise<{ path?: string; error?: string }> {
  const archivo = formData.get("archivo");
  if (!(archivo instanceof File) || archivo.size === 0) {
    return { error: "Selecciona un archivo." };
  }
  if (!TIPOS_GUIA_PERMITIDOS.includes(archivo.type)) {
    return { error: "Formato no permitido. Sube una foto (JPG/PNG/HEIC) o un PDF." };
  }
  if (archivo.size > 10 * 1024 * 1024) {
    return { error: "El archivo no puede superar 10 MB." };
  }

  const usuario = await getUsuarioActual();
  if (!usuario) return { error: "Debes iniciar sesión." };

  const extension = archivo.name.includes(".") ? archivo.name.split(".").pop() : "bin";
  const ruta = `despachos-industrial/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${extension}`;

  try {
    const path = await subirArchivo(ruta, archivo);
    return { path };
  } catch (e) {
    console.error("Error subiendo guía de remisión de despacho Industrial:", e);
    return { error: e instanceof Error ? e.message : "No se pudo subir el archivo." };
  }
}

export type CulminarDespachoIndustrialActionState = { error?: string; success?: boolean } | undefined;

// "Culminar proceso": exige guía de remisión (número + adjunto) ya
// subidos y pasa el despacho Industrial de BORRADOR a CULMINADO. Mismo criterio
// que culminarDespachoAction en lib/actions/despacho-actions.ts.
export async function culminarDespachoIndustrialAction(
  id: string,
  data: CulminarDespachoInput
): Promise<CulminarDespachoIndustrialActionState> {
  const parsed = culminarDespachoSchema.safeParse(data);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }

  const despacho = await prisma.despachoIndustrial.findUnique({ where: { id }, select: { estado: true } });
  if (!despacho) {
    return { error: "El despacho ya no existe. Actualiza la página e intenta de nuevo." };
  }
  if (despacho.estado === "CULMINADO") {
    return { success: true };
  }

  await prisma.despachoIndustrial.update({
    where: { id },
    data: {
      numeroGuiaRemision: parsed.data.numeroGuiaRemision,
      guiaRemisionArchivo: parsed.data.guiaRemisionArchivo,
      estado: "CULMINADO",
      culminadoEn: new Date(),
    },
  });

  revalidatePath(`/acopio/despacho-industrial/${id}`);
  revalidatePath("/acopio/despacho-industrial");
  return { success: true };
}

const NOMBRE_BANDEJA_BLANCA = "BANDEJA PLÁSTICA BLANCA";

// Peso neto de venta de cada tarja del Packing List Industrial Acopio
// (pedido explícito, 2026-12-10): editable solo mientras el despacho esté
// en BORRADOR, igual que la guía de remisión. pesoNetoVentaKg se calcula
// acá mismo (pesoBrutoVentaKg menos cantidadBandejasVenta * el pesoTaraKg
// VIGENTE de "BANDEJA PLÁSTICA BLANCA" en el catálogo de taras) y se
// guarda ya resuelto — no se vuelve a calcular si el catálogo cambia
// después.
export async function actualizarPesosVentaDespachoIndustrialAction(
  despachoId: string,
  filas: { tarjaId: string; cantidadBandejasVenta: number; pesoBrutoVentaKg: number }[]
): Promise<{ error?: string } | undefined> {
  const usuario = await getUsuarioActual();
  if (!usuario) return { error: "Debes iniciar sesión." };

  const despacho = await prisma.despachoIndustrial.findUnique({
    where: { id: despachoId },
    include: { tarjas: { select: { id: true } } },
  });
  if (!despacho) return { error: "El despacho ya no existe." };
  if (despacho.estado !== "BORRADOR") {
    return { error: "Solo se pueden editar los pesos de venta mientras el despacho esté en borrador." };
  }

  const idsDelDespacho = new Set(despacho.tarjas.map((t) => t.id));
  if (filas.some((f) => !idsDelDespacho.has(f.tarjaId))) {
    return { error: "Una de las tarjas ya no pertenece a este despacho. Actualiza la página e intenta de nuevo." };
  }
  if (filas.some((f) => f.cantidadBandejasVenta < 0 || f.pesoBrutoVentaKg < 0)) {
    return { error: "La cantidad de bandejas y el peso bruto no pueden ser negativos." };
  }

  const tipoBandejaBlanca = await prisma.tipoBandeja.findFirst({ where: { nombre: NOMBRE_BANDEJA_BLANCA } });
  if (!tipoBandejaBlanca) {
    return { error: `No se encontró "${NOMBRE_BANDEJA_BLANCA}" en el catálogo de taras.` };
  }
  const pesoTaraKg = Number(tipoBandejaBlanca.pesoTaraKg);

  await prisma.$transaction(
    filas.map((f) =>
      prisma.tarjaIndustrial.update({
        where: { id: f.tarjaId },
        data: {
          cantidadBandejasVenta: f.cantidadBandejasVenta,
          pesoBrutoVentaKg: f.pesoBrutoVentaKg,
          pesoNetoVentaKg: f.pesoBrutoVentaKg - f.cantidadBandejasVenta * pesoTaraKg,
        },
      })
    )
  );

  revalidatePath(`/acopio/despacho-industrial/${despachoId}`);
  return undefined;
}

// Anula un despacho industrial en BORRADOR (pedido explícito, 2026-12-10):
// uno ya CULMINADO no se puede eliminar (ya salió con guía de remisión).
// Las tarjas que tenía vuelven a quedar sin despachoId — "regresan a
// stock", es decir, vuelven a aparecer disponibles en Tarjas Industrial
// para incluirse en un despacho nuevo — y se les limpia cualquier peso de
// venta que ya tuvieran, porque era propio de ESTE despacho anulado.
export async function eliminarDespachoIndustrialAction(id: string): Promise<{ error?: string } | undefined> {
  const usuario = await getUsuarioActual();
  if (!usuario) return { error: "Debes iniciar sesión." };

  const despacho = await prisma.despachoIndustrial.findUnique({ where: { id } });
  if (!despacho) return { error: "El despacho ya no existe." };
  if (despacho.estado !== "BORRADOR") {
    return { error: "Solo se puede eliminar un despacho en borrador — uno ya culminado no se puede anular." };
  }

  await prisma.$transaction(async (tx) => {
    await tx.tarjaIndustrial.updateMany({
      where: { despachoId: id },
      data: { despachoId: null, cantidadBandejasVenta: null, pesoBrutoVentaKg: null, pesoNetoVentaKg: null },
    });
    await tx.despachoIndustrial.delete({ where: { id } });
  });

  revalidatePath("/acopio/despacho-industrial");
  revalidatePath("/acopio/tarjas-industrial");
  return undefined;
}
