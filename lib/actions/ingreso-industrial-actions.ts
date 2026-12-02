"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { getUsuarioActual } from "@/lib/auth/session";
import { subirArchivo } from "@/lib/storage";
import { ingresoIndustrialSchema, type IngresoIndustrialInput } from "@/lib/validations/ingreso-industrial";
import { TIPO_PRODUCTO_DESCARTE_PLANTA } from "@/lib/constants/industrial";
import { CAPACIDAD_MAXIMA_BANDEJAS_POR_PALLET } from "@/lib/constants/pallet";
import { maximoNumero, siguienteNumero } from "@/lib/utils";
import { generarTarjaIndustrialSiCorresponde } from "@/lib/tarjas";

export type IngresoIndustrialActionState = { error?: string; success?: boolean; id?: string } | undefined;

const TIPOS_GUIA_PERMITIDOS = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/heic"];

// Sube la foto/escaneo/PDF de la guía de remisión antes de registrar el
// ingreso Industrial Planta (mismo criterio que subirGuiaRemisionIngresoAction en
// lib/actions/ingreso-almacen-actions.ts) — nunca se confía en el nombre
// de archivo del cliente para la ruta final.
export async function subirGuiaRemisionIngresoIndustrialAction(formData: FormData): Promise<{ path?: string; error?: string }> {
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
  const ruta = `ingresos-industrial/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${extension}`;

  try {
    const path = await subirArchivo(ruta, archivo);
    return { path };
  } catch (e) {
    console.error("Error subiendo guía de remisión de Ingreso Industrial Planta:", e);
    return { error: e instanceof Error ? e.message : "No se pudo subir el archivo." };
  }
}

type LineaCalculada = {
  numeroPallet: number;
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

// Error interno usado solo para abortar la transacción con un mensaje
// amigable (Prisma hace rollback automático si el callback lanza).
class ErrorValidacion extends Error {}

// Regla de negocio: un pallet Industrial nunca mezcla bandejas de distinto tipo
// (p. ej. bandejas y jabas). Se valida entre las líneas nuevas que apuntan
// al mismo destino y contra el tipo de bandeja que ese pallet ya tenga.
function validarBandejaUniformeEnGrupo(lineas: LineaCalculada[]) {
  const tipos = new Set(lineas.map((l) => l.tipoBandejaId));
  if (tipos.size > 1) {
    throw new ErrorValidacion(
      "No se puede mezclar distintos tipos de bandeja (p. ej. bandejas y jabas) en un mismo pallet. Usa un pallet separado para cada tipo de bandeja."
    );
  }
}

async function validarBandejaContraExistente(
  lineas: LineaCalculada[],
  palletNumero: string,
  lineaExistente: { tipoBandejaId: string } | null
) {
  validarBandejaUniformeEnGrupo(lineas);
  if (lineaExistente && lineaExistente.tipoBandejaId !== lineas[0].tipoBandejaId) {
    throw new ErrorValidacion(
      `No se puede asignar esta línea al pallet ${palletNumero}: ya tiene un tipo de bandeja distinto. No se pueden mezclar tipos de bandeja en un mismo pallet.`
    );
  }
}

// Calcula tara/neto por línea y valida que los tipos de bandeja/pallet
// referenciados sigan existiendo. Compartido por crear y actualizar.
async function calcularLineas(pallets: IngresoIndustrialInput["pallets"]): Promise<LineaCalculada[]> {
  const tiposBandeja = await prisma.tipoBandeja.findMany({
    where: { id: { in: pallets.map((p) => p.tipoBandejaId) } },
  });
  const taraPorTipoBandeja = new Map(tiposBandeja.map((t) => [t.id, Number(t.pesoTaraKg)]));

  const idsTipoPallet = pallets.map((p) => p.tipoPalletId).filter((id): id is string => !!id);
  const tiposPallet = idsTipoPallet.length
    ? await prisma.tipoPallet.findMany({ where: { id: { in: idsTipoPallet } } })
    : [];
  const taraPorTipoPallet = new Map(tiposPallet.map((t) => [t.id, Number(t.pesoTaraKg)]));

  for (const linea of pallets) {
    if (!taraPorTipoBandeja.has(linea.tipoBandejaId)) {
      throw new ErrorValidacion("Uno de los tipos de bandeja seleccionados ya no existe. Actualiza la página e intenta de nuevo.");
    }
    if (linea.tipoPalletId && !taraPorTipoPallet.has(linea.tipoPalletId)) {
      throw new ErrorValidacion("Uno de los tipos de pallet seleccionados ya no existe. Actualiza la página e intenta de nuevo.");
    }
  }

  return pallets.map((linea, index) => {
    const taraBandejas = linea.cantidadBandejas * (taraPorTipoBandeja.get(linea.tipoBandejaId) ?? 0);
    const taraPallet = linea.tipoPalletId ? taraPorTipoPallet.get(linea.tipoPalletId) ?? 0 : 0;
    const pesoTaraTotalKg = taraBandejas + taraPallet;
    return {
      numeroPallet: index + 1,
      variedad: linea.variedad,
      fechaCosecha: linea.fechaCosecha,
      tipoProducto: TIPO_PRODUCTO_DESCARTE_PLANTA,
      tipoBandejaId: linea.tipoBandejaId,
      tipoPalletId: linea.tipoPalletId || null,
      cantidadBandejas: linea.cantidadBandejas,
      pesoBrutoTotalKg: linea.pesoBrutoTotalKg,
      pesoTaraTotalKg,
      pesoNetoKg: linea.pesoBrutoTotalKg - pesoTaraTotalKg,
      pesoNetoGrKg: linea.pesoNetoGrKg ? linea.pesoNetoGrKg : null,
      palletAsignado: linea.palletAsignado,
    };
  });
}

// Agrupa las líneas por destino: pallets nuevos (identificados por un id
// temporal generado en el cliente) y pallets físicos ya existentes.
function agruparPorDestino(lineasCalculadas: LineaCalculada[]) {
  const gruposNuevo = new Map<string, LineaCalculada[]>();
  const gruposExistente = new Map<string, LineaCalculada[]>();

  for (const linea of lineasCalculadas) {
    const separador = linea.palletAsignado.indexOf(":");
    const tipo = separador === -1 ? "" : linea.palletAsignado.slice(0, separador);
    const id = separador === -1 ? "" : linea.palletAsignado.slice(separador + 1);

    if (tipo === "nuevo" && id) {
      const arr = gruposNuevo.get(id) ?? [];
      arr.push(linea);
      gruposNuevo.set(id, arr);
    } else if (tipo === "existente" && id) {
      const arr = gruposExistente.get(id) ?? [];
      arr.push(linea);
      gruposExistente.set(id, arr);
    } else {
      throw new ErrorValidacion("Falta asignar una de las líneas a un pallet (nuevo o existente).");
    }
  }

  for (const lineas of gruposNuevo.values()) {
    validarBandejaUniformeEnGrupo(lineas);
    const total = lineas.reduce((acc, l) => acc + l.cantidadBandejas, 0);
    if (total > CAPACIDAD_MAXIMA_BANDEJAS_POR_PALLET) {
      throw new ErrorValidacion(`Un pallet nuevo no puede superar ${CAPACIDAD_MAXIMA_BANDEJAS_POR_PALLET} bandejas.`);
    }
  }

  return { gruposNuevo, gruposExistente };
}

function sumar(lineas: LineaCalculada[]) {
  return {
    bandejas: lineas.reduce((acc, l) => acc + l.cantidadBandejas, 0),
    bruto: lineas.reduce((acc, l) => acc + l.pesoBrutoTotalKg, 0),
    tara: lineas.reduce((acc, l) => acc + l.pesoTaraTotalKg, 0),
    neto: lineas.reduce((acc, l) => acc + l.pesoNetoKg, 0),
  };
}

function datosLineaCrear(linea: LineaCalculada, palletId: string) {
  return {
    numeroPallet: linea.numeroPallet,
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

export async function crearIngresoIndustrialAction(data: IngresoIndustrialInput): Promise<IngresoIndustrialActionState> {
  const parsed = ingresoIndustrialSchema.safeParse(data);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }

  try {
    const lineasCalculadas = await calcularLineas(parsed.data.pallets);
    const { gruposNuevo, gruposExistente } = agruparPorDestino(lineasCalculadas);

    const idsExistentes = Array.from(gruposExistente.keys());
    const palletsExistentes = idsExistentes.length
      ? await prisma.palletIndustrial.findMany({ where: { id: { in: idsExistentes } } })
      : [];
    const palletPorId = new Map(palletsExistentes.map((p) => [p.id, p]));

    for (const [palletId, lineas] of gruposExistente) {
      const pallet = palletPorId.get(palletId);
      if (!pallet || pallet.estado !== "ABIERTO" || pallet.origen !== "DESCARTE_PLANTA") {
        return {
          error: "Uno de los pallets existentes seleccionados ya no está disponible. Actualiza la página e intenta de nuevo.",
        };
      }
      const { bandejas } = sumar(lineas);
      if (pallet.cantidadBandejas + bandejas > CAPACIDAD_MAXIMA_BANDEJAS_POR_PALLET) {
        return {
          error: `El pallet ${pallet.numero} solo tiene espacio para ${
            CAPACIDAD_MAXIMA_BANDEJAS_POR_PALLET - pallet.cantidadBandejas
          } bandejas más.`,
        };
      }
      const lineaExistente = await prisma.ingresoIndustrialPallet.findFirst({
        where: { palletId },
        select: { tipoBandejaId: true },
      });
      await validarBandejaContraExistente(lineas, pallet.numero, lineaExistente);
    }

    const usuario = await getUsuarioActual();
    const ingresosExistentes = await prisma.ingresoIndustrial.findMany({ select: { numero: true } });
    const numero = siguienteNumero(ingresosExistentes.map((i) => i.numero), "INDUSTRIAL-");

    const nuevoIngreso = await prisma.$transaction(async (tx) => {
      const tempIdAPalletId = new Map<string, string>();
      const palletsIndustrialExistentesNumeros = await tx.palletIndustrial.findMany({ select: { numero: true } });
      let contador = maximoNumero(palletsIndustrialExistentesNumeros.map((p) => p.numero), "PINDUSTRIAL-");

      for (const [tempId, lineas] of gruposNuevo) {
        contador += 1;
        const { bandejas, bruto, tara, neto } = sumar(lineas);
        const nuevoPallet = await tx.palletIndustrial.create({
          data: {
            numero: `PINDUSTRIAL-${String(contador).padStart(4, "0")}`,
            origen: "DESCARTE_PLANTA",
            cantidadBandejas: bandejas,
            pesoBrutoTotalKg: bruto,
            pesoTaraTotalKg: tara,
            pesoNetoKg: neto,
            estado: bandejas >= CAPACIDAD_MAXIMA_BANDEJAS_POR_PALLET ? "CERRADO" : "ABIERTO",
            creadoPorId: usuario?.id,
          },
        });
        await generarTarjaIndustrialSiCorresponde(nuevoPallet.id, usuario?.id, tx);
        tempIdAPalletId.set(tempId, nuevoPallet.id);
      }

      for (const [palletId, lineas] of gruposExistente) {
        const pallet = palletPorId.get(palletId)!;
        const { bandejas, bruto, tara, neto } = sumar(lineas);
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
        await generarTarjaIndustrialSiCorresponde(palletId, usuario?.id, tx);
      }

      return tx.ingresoIndustrial.create({
        data: {
          numero,
          horaIngreso: parsed.data.horaIngreso,
          placaTransporte: parsed.data.placaTransporte,
          conductor: parsed.data.conductor,
          numeroGuiaRemision: parsed.data.numeroGuiaRemision,
          guiaRemisionArchivo: parsed.data.guiaRemisionArchivo,
          observaciones: parsed.data.observaciones || null,
          creadoPorId: usuario?.id,
          pallets: {
            create: lineasCalculadas.map((linea) => {
              const separador = linea.palletAsignado.indexOf(":");
              const tipo = linea.palletAsignado.slice(0, separador);
              const id = linea.palletAsignado.slice(separador + 1);
              const palletId = tipo === "nuevo" ? tempIdAPalletId.get(id)! : id;
              return datosLineaCrear(linea, palletId);
            }),
          },
        },
      });
    });

    revalidatePath("/acopio/ingreso-industrial");
    return { success: true, id: nuevoIngreso.id };
  } catch (e) {
    if (e instanceof ErrorValidacion) return { error: e.message };
    console.error("Error inesperado en ingreso Industrial Planta:", e);
    return { error: e instanceof Error ? `Error inesperado: ${e.message}` : "Error inesperado al guardar el ingreso." };
  }
}

export async function actualizarIngresoIndustrialAction(
  ingresoId: string,
  data: IngresoIndustrialInput
): Promise<IngresoIndustrialActionState> {
  const parsed = ingresoIndustrialSchema.safeParse(data);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }

  const ingresoExistente = await prisma.ingresoIndustrial.findUnique({
    where: { id: ingresoId },
    include: { pallets: true },
  });
  if (!ingresoExistente) {
    return { error: "El ingreso ya no existe. Actualiza la página e intenta de nuevo." };
  }

  try {
    const lineasCalculadas = await calcularLineas(parsed.data.pallets);
    const { gruposNuevo, gruposExistente } = agruparPorDestino(lineasCalculadas);
    const usuario = await getUsuarioActual();

    await prisma.$transaction(async (tx) => {
      // 1. Revertir la contribución de las líneas ANTERIORES de este
      //    ingreso en sus pallets (para no arrastrar datos viejos).
      for (const lineaVieja of ingresoExistente.pallets) {
        const pallet = await tx.palletIndustrial.update({
          where: { id: lineaVieja.palletId },
          data: {
            cantidadBandejas: { decrement: lineaVieja.cantidadBandejas },
            pesoBrutoTotalKg: { decrement: lineaVieja.pesoBrutoTotalKg },
            pesoTaraTotalKg: { decrement: lineaVieja.pesoTaraTotalKg },
            pesoNetoKg: { decrement: lineaVieja.pesoNetoKg },
          },
        });
        const nuevaCantidad = Math.max(0, pallet.cantidadBandejas);
        await tx.palletIndustrial.update({
          where: { id: lineaVieja.palletId },
          data: { estado: nuevaCantidad >= CAPACIDAD_MAXIMA_BANDEJAS_POR_PALLET ? "CERRADO" : "ABIERTO" },
        });
      }

      // 2. Borrar las líneas anteriores.
      await tx.ingresoIndustrialPallet.deleteMany({ where: { ingresoIndustrialId: ingresoId } });

      // 3. Validar capacidad de los pallets existentes contra su estado YA
      //    revertido (si esta edición vuelve a usar el mismo pallet, su
      //    espacio liberado en el paso 1 ya está disponible aquí).
      const idsExistentes = Array.from(gruposExistente.keys());
      const palletsExistentesDb = idsExistentes.length
        ? await tx.palletIndustrial.findMany({ where: { id: { in: idsExistentes } } })
        : [];
      const palletPorId = new Map(palletsExistentesDb.map((p) => [p.id, p]));

      for (const [palletId, lineas] of gruposExistente) {
        const pallet = palletPorId.get(palletId);
        if (!pallet || pallet.origen !== "DESCARTE_PLANTA") {
          throw new ErrorValidacion(
            "Uno de los pallets existentes seleccionados ya no está disponible. Actualiza la página e intenta de nuevo."
          );
        }
        const { bandejas } = sumar(lineas);
        if (pallet.cantidadBandejas + bandejas > CAPACIDAD_MAXIMA_BANDEJAS_POR_PALLET) {
          throw new ErrorValidacion(
            `El pallet ${pallet.numero} solo tiene espacio para ${
              CAPACIDAD_MAXIMA_BANDEJAS_POR_PALLET - pallet.cantidadBandejas
            } bandejas más.`
          );
        }
        const lineaExistente = await tx.ingresoIndustrialPallet.findFirst({
          where: { palletId },
          select: { tipoBandejaId: true },
        });
        await validarBandejaContraExistente(lineas, pallet.numero, lineaExistente);
      }

      // 4. Crear pallets nuevos e incrementar los existentes (igual que al
      //    crear un ingreso).
      const tempIdAPalletId = new Map<string, string>();
      const palletsIndustrialExistentesNumeros = await tx.palletIndustrial.findMany({ select: { numero: true } });
      let contador = maximoNumero(palletsIndustrialExistentesNumeros.map((p) => p.numero), "PINDUSTRIAL-");

      for (const [tempId, lineas] of gruposNuevo) {
        contador += 1;
        const { bandejas, bruto, tara, neto } = sumar(lineas);
        const nuevoPallet = await tx.palletIndustrial.create({
          data: {
            numero: `PINDUSTRIAL-${String(contador).padStart(4, "0")}`,
            origen: "DESCARTE_PLANTA",
            cantidadBandejas: bandejas,
            pesoBrutoTotalKg: bruto,
            pesoTaraTotalKg: tara,
            pesoNetoKg: neto,
            estado: bandejas >= CAPACIDAD_MAXIMA_BANDEJAS_POR_PALLET ? "CERRADO" : "ABIERTO",
            creadoPorId: usuario?.id,
          },
        });
        await generarTarjaIndustrialSiCorresponde(nuevoPallet.id, usuario?.id, tx);
        tempIdAPalletId.set(tempId, nuevoPallet.id);
      }

      for (const [palletId, lineas] of gruposExistente) {
        const pallet = palletPorId.get(palletId)!;
        const { bandejas, bruto, tara, neto } = sumar(lineas);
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
        await generarTarjaIndustrialSiCorresponde(palletId, usuario?.id, tx);
      }

      // 5. Crear las líneas nuevas y actualizar la cabecera del ingreso.
      await tx.ingresoIndustrial.update({
        where: { id: ingresoId },
        data: {
          horaIngreso: parsed.data.horaIngreso,
          placaTransporte: parsed.data.placaTransporte,
          conductor: parsed.data.conductor,
          numeroGuiaRemision: parsed.data.numeroGuiaRemision,
          guiaRemisionArchivo: parsed.data.guiaRemisionArchivo,
          observaciones: parsed.data.observaciones || null,
          pallets: {
            create: lineasCalculadas.map((linea) => {
              const separador = linea.palletAsignado.indexOf(":");
              const tipo = linea.palletAsignado.slice(0, separador);
              const id = linea.palletAsignado.slice(separador + 1);
              const palletId = tipo === "nuevo" ? tempIdAPalletId.get(id)! : id;
              return datosLineaCrear(linea, palletId);
            }),
          },
        },
      });
    });

    revalidatePath("/acopio/ingreso-industrial");
    revalidatePath(`/acopio/ingreso-industrial/${ingresoId}`);
    revalidatePath("/acopio/tarjas-industrial");
    return { success: true };
  } catch (e) {
    if (e instanceof ErrorValidacion) return { error: e.message };
    console.error("Error inesperado en ingreso Industrial Planta:", e);
    return { error: e instanceof Error ? `Error inesperado: ${e.message}` : "Error inesperado al guardar el ingreso." };
  }
}
