"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { getUsuarioActual } from "@/lib/auth/session";
import { separacionPalletSchema, type SeparacionPalletInput } from "@/lib/validations/separacion-pallet";
import { CAPACIDAD_MAXIMA_BANDEJAS_POR_PALLET } from "@/lib/constants/pallet";
import { maximoNumero } from "@/lib/utils";
import { generarTarjaIndustrialSiCorresponde } from "@/lib/tarjas";
import {
  ErrorValidacion,
  agruparPorDestino,
  cargarTaras,
  calcularTaraYNeto,
  sumarPesos,
  validarContraExistente,
  validarTiposExisten,
} from "@/lib/pallets-industrial";

export type PalletResultadoSeparacion = {
  id: string;
  numero: string;
  tipoProducto: string;
  cantidadBandejas: number;
  pesoNetoKg: string;
};

export type SeparacionPalletActionState = { error?: string; success?: boolean; pallets?: PalletResultadoSeparacion[] } | undefined;

type LineaCalculada = {
  variedad: string;
  fechaCosecha: Date;
  tipoProducto: string;
  tipoBandejaId: string;
  tipoPalletId: string | null;
  cantidadBandejas: number;
  pesoBrutoTotalKg: number;
  pesoTaraTotalKg: number;
  pesoNetoKg: number;
  palletAsignado: string;
};

// Tolerancia solo para errores de coma flotante (ver fórmula en
// lib/pallets-industrial.ts), redondeado a 3 decimales (misma precisión
// que la base, ver SeparacionPalletLinea.pesoNetoKg en prisma/schema.prisma).
const EPSILON_KG = 0.0005;

function datosLineaSeparacion(linea: LineaCalculada, separacionId: string, palletId: string) {
  return {
    separacionId,
    palletId,
    variedad: linea.variedad,
    fechaCosecha: linea.fechaCosecha,
    tipoProducto: linea.tipoProducto,
    tipoBandejaId: linea.tipoBandejaId,
    tipoPalletId: linea.tipoPalletId,
    cantidadBandejas: linea.cantidadBandejas,
    pesoBrutoTotalKg: linea.pesoBrutoTotalKg,
    pesoTaraTotalKg: linea.pesoTaraTotalKg,
    pesoNetoKg: linea.pesoNetoKg,
    // Ya no se pide en este formulario (pedido explícito, 2026-12-15) --
    // Ingreso Industrial sigue teniendo su propio campo, sin relación con
    // este.
    pesoNetoGrKg: null,
  };
}

export async function separarPalletIndustrialAction(
  palletOrigenId: string,
  data: SeparacionPalletInput
): Promise<SeparacionPalletActionState> {
  const usuario = await getUsuarioActual();
  if (!usuario) return { error: "Debes iniciar sesión para separar una tarja." };

  const parsed = separacionPalletSchema.safeParse(data);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }

  const palletOrigen = await prisma.palletIndustrial.findUnique({
    where: { id: palletOrigenId },
    include: { tarja: true },
  });
  if (!palletOrigen) return { error: "El pallet ya no existe. Actualiza la página e intenta de nuevo." };
  if (palletOrigen.estado === "SEPARADO") return { error: "Esta tarja ya fue separada antes." };
  // Mismo criterio que ya usa el sistema para no despachar dos veces la
  // misma tarja (ver despacho-industrial-actions.ts) — pedido explícito,
  // 2026-12-02.
  if (palletOrigen.tarja?.despachoId) {
    return { error: "Esta tarja ya fue asignada a un despacho, no se puede separar." };
  }

  try {
    const { taraPorTipoBandeja, taraPorTipoPallet } = await cargarTaras(
      parsed.data.lineas.map((l) => l.tipoBandejaId),
      parsed.data.lineas.map((l) => l.tipoPalletId).filter((id): id is string => !!id)
    );
    validarTiposExisten(parsed.data.lineas, taraPorTipoBandeja, taraPorTipoPallet);

    const lineasCalculadas: LineaCalculada[] = parsed.data.lineas.map((linea) => {
      const { pesoTaraTotalKg, pesoNetoKg } = calcularTaraYNeto(
        {
          tipoBandejaId: linea.tipoBandejaId,
          tipoPalletId: linea.tipoPalletId || null,
          cantidadBandejas: linea.cantidadBandejas,
          pesoBrutoTotalKg: linea.pesoBrutoTotalKg,
        },
        taraPorTipoBandeja,
        taraPorTipoPallet
      );
      return {
        variedad: linea.variedad,
        fechaCosecha: linea.fechaCosecha,
        tipoProducto: linea.tipoProducto,
        tipoBandejaId: linea.tipoBandejaId,
        tipoPalletId: linea.tipoPalletId || null,
        cantidadBandejas: linea.cantidadBandejas,
        pesoBrutoTotalKg: linea.pesoBrutoTotalKg,
        pesoTaraTotalKg,
        pesoNetoKg,
        palletAsignado: linea.palletAsignado,
      };
    });

    // Control obligatorio: el peso neto distribuido no puede EXCEDER al
    // peso neto original (pedido explícito, 2026-12-15: ya no hace falta
    // que sea exacto -- la diferencia que queda sin distribuir es
    // deshidratado, ver cálculo de "Deshidratado" en el formulario).
    const sumaNeto = Math.round(lineasCalculadas.reduce((acc, l) => acc + l.pesoNetoKg, 0) * 1000) / 1000;
    const netoOriginal = Math.round(Number(palletOrigen.pesoNetoKg) * 1000) / 1000;
    const diferencia = Math.round((sumaNeto - netoOriginal) * 1000) / 1000;
    if (diferencia > EPSILON_KG) {
      return { error: `La suma de los pesos netos excede al original en ${diferencia.toFixed(3)} kg.` };
    }

    const { gruposNuevo, gruposExistente } = agruparPorDestino(lineasCalculadas);

    const idsExistentes = Array.from(gruposExistente.keys());
    if (idsExistentes.includes(palletOrigenId)) {
      return { error: "No puedes asignar una línea de la separación al mismo pallet que estás separando." };
    }
    const palletsExistentes = idsExistentes.length
      ? await prisma.palletIndustrial.findMany({ where: { id: { in: idsExistentes } } })
      : [];
    const palletPorId = new Map(palletsExistentes.map((p) => [p.id, p]));

    for (const [palletId, lineas] of gruposExistente) {
      const pallet = palletPorId.get(palletId);
      if (!pallet || pallet.estado !== "ABIERTO" || (pallet.origen !== "DESCARTE_PLANTA" && pallet.origen !== "SEPARACION")) {
        return {
          error: "Uno de los pallets existentes seleccionados ya no está disponible. Actualiza la página e intenta de nuevo.",
        };
      }
      const { bandejas } = sumarPesos(lineas);
      if (pallet.cantidadBandejas + bandejas > CAPACIDAD_MAXIMA_BANDEJAS_POR_PALLET) {
        return {
          error: `El pallet ${pallet.numero} solo tiene espacio para ${
            CAPACIDAD_MAXIMA_BANDEJAS_POR_PALLET - pallet.cantidadBandejas
          } bandejas más.`,
        };
      }
      // El pallet destino puede ya tener líneas de un Ingreso Industrial
      // normal y/o de una separación anterior — se valida uniformidad
      // (bandeja + tipo de producto) contra ambas fuentes.
      const lineaExistenteIngreso = await prisma.ingresoIndustrialPallet.findFirst({
        where: { palletId },
        select: { tipoBandejaId: true, tipoProducto: true },
      });
      const lineaExistenteSeparacion = await prisma.separacionPalletLinea.findFirst({
        where: { palletId },
        select: { tipoBandejaId: true, tipoProducto: true },
      });
      validarContraExistente(lineas, pallet.numero, lineaExistenteIngreso);
      if (lineaExistenteSeparacion) validarContraExistente(lineas, pallet.numero, lineaExistenteSeparacion);
    }

    const palletsResultado = await prisma.$transaction(
      async (tx) => {
        const separacion = await tx.separacionPalletIndustrial.create({
          data: { palletOrigenId, creadoPorId: usuario.id },
        });

        const tempIdAPalletId = new Map<string, string>();
        const numerosExistentes = await tx.palletIndustrial.findMany({ select: { numero: true } });
        let contador = maximoNumero(numerosExistentes.map((p) => p.numero), "PINDUSTRIAL-");

        const resultado: PalletResultadoSeparacion[] = [];

        for (const [tempId, lineas] of gruposNuevo) {
          contador += 1;
          const { bandejas, bruto, tara, neto } = sumarPesos(lineas);
          const numero = `PINDUSTRIAL-${String(contador).padStart(4, "0")}`;
          const nuevoPallet = await tx.palletIndustrial.create({
            data: {
              numero,
              origen: "SEPARACION",
              separacionId: separacion.id,
              cantidadBandejas: bandejas,
              pesoBrutoTotalKg: bruto,
              pesoTaraTotalKg: tara,
              pesoNetoKg: neto,
              estado: bandejas >= CAPACIDAD_MAXIMA_BANDEJAS_POR_PALLET ? "CERRADO" : "ABIERTO",
              creadoPorId: usuario.id,
            },
          });
          for (const linea of lineas) {
            await tx.separacionPalletLinea.create({ data: datosLineaSeparacion(linea, separacion.id, nuevoPallet.id) });
          }
          await generarTarjaIndustrialSiCorresponde(nuevoPallet.id, usuario.id, tx);
          tempIdAPalletId.set(tempId, nuevoPallet.id);
          resultado.push({ id: nuevoPallet.id, numero, tipoProducto: lineas[0].tipoProducto, cantidadBandejas: bandejas, pesoNetoKg: neto.toFixed(3) });
        }

        for (const [palletId, lineas] of gruposExistente) {
          const pallet = palletPorId.get(palletId)!;
          const { bandejas, bruto, tara, neto } = sumarPesos(lineas);
          const nuevaCantidad = pallet.cantidadBandejas + bandejas;
          await tx.palletIndustrial.update({
            where: { id: palletId },
            data: {
              cantidadBandejas: { increment: bandejas },
              pesoBrutoTotalKg: { increment: bruto },
              pesoTaraTotalKg: { increment: tara },
              pesoNetoKg: { increment: neto },
              estado: nuevaCantidad >= CAPACIDAD_MAXIMA_BANDEJAS_POR_PALLET ? "CERRADO" : "ABIERTO",
            },
          });
          for (const linea of lineas) {
            await tx.separacionPalletLinea.create({ data: datosLineaSeparacion(linea, separacion.id, palletId) });
          }
          await generarTarjaIndustrialSiCorresponde(palletId, usuario.id, tx);
          resultado.push({ id: palletId, numero: pallet.numero, tipoProducto: lineas[0].tipoProducto, cantidadBandejas: bandejas, pesoNetoKg: neto.toFixed(3) });
        }

        // El pallet original queda como registro histórico, intacto en
        // todos sus demás campos (pedido explícito, 2026-12-02).
        await tx.palletIndustrial.update({ where: { id: palletOrigenId }, data: { estado: "SEPARADO" } });

        return resultado;
      },
      { timeout: 60000, maxWait: 15000 }
    );

    revalidatePath("/acopio/tarjas-industrial");
    revalidatePath(`/acopio/tarjas-industrial/${palletOrigenId}`);
    for (const p of palletsResultado) revalidatePath(`/acopio/tarjas-industrial/${p.id}`);

    return { success: true, pallets: palletsResultado };
  } catch (e) {
    if (e instanceof ErrorValidacion) return { error: e.message };
    console.error("Error inesperado al separar el pallet Industrial:", e);
    return { error: e instanceof Error ? `Error inesperado: ${e.message}` : "Error inesperado al guardar la separación." };
  }
}

export type AnularSeparacionActionState = { error?: string } | undefined;

// Deshace una separación (pedido explícito, 2026-12-15): borra las tarjas
// nuevas que resultaron y el registro de la separación, dejando el pallet
// origen otra vez disponible (ABIERTO/CERRADO según cuántas bandejas ya
// tenía -- esos campos nunca se tocaron al separar). Bloqueada si CUALQUIER
// tarja resultante ya se despachó, ya se volvió a separar, o ya recibió
// contenido de otro origen (otro Ingreso Industrial o otra separación) --
// en esos casos borrarla se llevaría datos que no son de esta separación.
export async function anularSeparacionPalletIndustrialAction(palletOrigenId: string): Promise<AnularSeparacionActionState> {
  const usuario = await getUsuarioActual();
  if (!usuario) return { error: "Debes iniciar sesión." };

  const pallet = await prisma.palletIndustrial.findUnique({
    where: { id: palletOrigenId },
    include: {
      separacionComoOrigen: {
        include: {
          palletsResultantes: {
            include: { tarja: true, separacionComoOrigen: { select: { id: true } } },
          },
        },
      },
    },
  });
  if (!pallet) return { error: "El pallet ya no existe. Actualiza la página e intenta de nuevo." };

  const separacion = pallet.separacionComoOrigen;
  if (!separacion) return { error: "Esta tarja no tiene ninguna separación para anular." };

  for (const resultante of separacion.palletsResultantes) {
    if (resultante.tarja?.despachoId) {
      return { error: `La tarja ${resultante.numero} ya fue despachada, no se puede anular la separación.` };
    }
    if (resultante.separacionComoOrigen) {
      return { error: `La tarja ${resultante.numero} ya fue separada a su vez, no se puede anular.` };
    }
  }

  const idsResultantes = separacion.palletsResultantes.map((p) => p.id);
  const [ingresosExtra, lineasExtra] = await Promise.all([
    prisma.ingresoIndustrialPallet.count({ where: { palletId: { in: idsResultantes } } }),
    prisma.separacionPalletLinea.count({ where: { palletId: { in: idsResultantes }, separacionId: { not: separacion.id } } }),
  ]);
  if (ingresosExtra > 0 || lineasExtra > 0) {
    return {
      error: "Una de las tarjas resultantes ya recibió más contenido después de la separación, no se puede anular.",
    };
  }

  await prisma.$transaction(async (tx) => {
    // El orden importa: SeparacionPalletLinea.palletId NO tiene onDelete
    // Cascade (solo separacionId lo tiene) -- hay que vaciarlo a mano antes
    // de poder borrar los pallets hijos, si no la FK lo rechaza.
    await tx.separacionPalletLinea.deleteMany({ where: { separacionId: separacion.id } });
    await tx.tarjaIndustrial.deleteMany({ where: { palletId: { in: idsResultantes } } });
    await tx.palletIndustrial.deleteMany({ where: { id: { in: idsResultantes } } });
    await tx.separacionPalletIndustrial.delete({ where: { id: separacion.id } });
    await tx.palletIndustrial.update({
      where: { id: palletOrigenId },
      data: { estado: pallet.cantidadBandejas >= CAPACIDAD_MAXIMA_BANDEJAS_POR_PALLET ? "CERRADO" : "ABIERTO" },
    });
  });

  revalidatePath("/acopio/tarjas-industrial");
  revalidatePath(`/acopio/tarjas-industrial/${palletOrigenId}`);
  for (const id of idsResultantes) revalidatePath(`/acopio/tarjas-industrial/${id}`);

  return undefined;
}
