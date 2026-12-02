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
  pesoNetoGrKg: number | null;
  palletAsignado: string;
};

// Tolerancia solo para errores de coma flotante (ver fórmula en
// lib/pallets-industrial.ts) — nunca una tolerancia real de negocio: el
// pedido explícito es que el peso neto distribuido sea EXACTO al original,
// redondeado a 3 decimales (misma precisión que la base, ver
// SeparacionPalletLinea.pesoNetoKg en prisma/schema.prisma).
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
    pesoNetoGrKg: linea.pesoNetoGrKg,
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
        pesoNetoGrKg: linea.pesoNetoGrKg ? linea.pesoNetoGrKg : null,
        palletAsignado: linea.palletAsignado,
      };
    });

    // Control obligatorio (pedido explícito, 2026-12-02): el peso neto
    // distribuido debe ser EXACTO al peso neto original.
    const sumaNeto = Math.round(lineasCalculadas.reduce((acc, l) => acc + l.pesoNetoKg, 0) * 1000) / 1000;
    const netoOriginal = Math.round(Number(palletOrigen.pesoNetoKg) * 1000) / 1000;
    const diferencia = Math.round((sumaNeto - netoOriginal) * 1000) / 1000;
    if (Math.abs(diferencia) > EPSILON_KG) {
      if (diferencia > 0) {
        return { error: `La suma de los pesos netos excede al original en ${diferencia.toFixed(3)} kg.` };
      }
      return { error: `Falta distribuir ${Math.abs(diferencia).toFixed(3)} kg de peso neto para igualar el original.` };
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
