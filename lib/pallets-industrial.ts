import { prisma } from "@/lib/db/prisma";
import { CAPACIDAD_MAXIMA_BANDEJAS_POR_PALLET } from "@/lib/constants/pallet";

// Lógica compartida entre Ingreso Industrial Planta
// (lib/actions/ingreso-industrial-actions.ts) y Separación de tarjas
// (lib/actions/separacion-pallet-actions.ts) — misma fórmula de tara/neto y
// mismas validaciones de pallet en ambos flujos, nunca duplicadas.

// Error interno usado solo para abortar una transacción con un mensaje
// amigable (Prisma hace rollback automático si el callback lanza).
export class ErrorValidacion extends Error {}

export async function cargarTaras(
  idsTipoBandeja: string[],
  idsTipoPallet: string[]
): Promise<{ taraPorTipoBandeja: Map<string, number>; taraPorTipoPallet: Map<string, number> }> {
  const tiposBandeja = await prisma.tipoBandeja.findMany({ where: { id: { in: idsTipoBandeja } } });
  const taraPorTipoBandeja = new Map(tiposBandeja.map((t) => [t.id, Number(t.pesoTaraKg)]));

  const tiposPallet = idsTipoPallet.length
    ? await prisma.tipoPallet.findMany({ where: { id: { in: idsTipoPallet } } })
    : [];
  const taraPorTipoPallet = new Map(tiposPallet.map((t) => [t.id, Number(t.pesoTaraKg)]));

  return { taraPorTipoBandeja, taraPorTipoPallet };
}

export function validarTiposExisten(
  lineas: { tipoBandejaId: string; tipoPalletId?: string | null }[],
  taraPorTipoBandeja: Map<string, number>,
  taraPorTipoPallet: Map<string, number>
) {
  for (const linea of lineas) {
    if (!taraPorTipoBandeja.has(linea.tipoBandejaId)) {
      throw new ErrorValidacion("Uno de los tipos de bandeja seleccionados ya no existe. Actualiza la página e intenta de nuevo.");
    }
    if (linea.tipoPalletId && !taraPorTipoPallet.has(linea.tipoPalletId)) {
      throw new ErrorValidacion("Uno de los tipos de pallet seleccionados ya no existe. Actualiza la página e intenta de nuevo.");
    }
  }
}

export function calcularTaraYNeto(
  linea: { tipoBandejaId: string; tipoPalletId: string | null; cantidadBandejas: number; pesoBrutoTotalKg: number },
  taraPorTipoBandeja: Map<string, number>,
  taraPorTipoPallet: Map<string, number>
): { pesoTaraTotalKg: number; pesoNetoKg: number } {
  const taraBandejas = linea.cantidadBandejas * (taraPorTipoBandeja.get(linea.tipoBandejaId) ?? 0);
  const taraPallet = linea.tipoPalletId ? taraPorTipoPallet.get(linea.tipoPalletId) ?? 0 : 0;
  const pesoTaraTotalKg = taraBandejas + taraPallet;
  return { pesoTaraTotalKg, pesoNetoKg: linea.pesoBrutoTotalKg - pesoTaraTotalKg };
}

// Regla de negocio: un pallet Industrial nunca mezcla bandejas de distinto
// tipo (p. ej. bandejas y jabas) ni tipos de producto distintos (p. ej.
// Descarte Planta y Desmedro) — se valida entre las líneas nuevas que
// apuntan al mismo destino y contra lo que ese pallet ya tenga.
export function validarUniformidadEnGrupo(lineas: { tipoBandejaId: string; tipoProducto: string }[]) {
  const tiposBandeja = new Set(lineas.map((l) => l.tipoBandejaId));
  if (tiposBandeja.size > 1) {
    throw new ErrorValidacion(
      "No se puede mezclar distintos tipos de bandeja (p. ej. bandejas y jabas) en un mismo pallet. Usa un pallet separado para cada tipo de bandeja."
    );
  }
  const tiposProducto = new Set(lineas.map((l) => l.tipoProducto));
  if (tiposProducto.size > 1) {
    throw new ErrorValidacion(
      "No se puede mezclar distintos tipos de producto (p. ej. Descarte Planta y Desmedro) en un mismo pallet. Usa un pallet separado para cada tipo de producto."
    );
  }
}

export function validarContraExistente(
  lineas: { tipoBandejaId: string; tipoProducto: string }[],
  palletNumero: string,
  lineaExistente: { tipoBandejaId: string; tipoProducto: string } | null
) {
  validarUniformidadEnGrupo(lineas);
  if (lineaExistente && lineaExistente.tipoBandejaId !== lineas[0].tipoBandejaId) {
    throw new ErrorValidacion(
      `No se puede asignar esta línea al pallet ${palletNumero}: ya tiene un tipo de bandeja distinto. No se pueden mezclar tipos de bandeja en un mismo pallet.`
    );
  }
  if (lineaExistente && lineaExistente.tipoProducto !== lineas[0].tipoProducto) {
    throw new ErrorValidacion(
      `No se puede asignar esta línea al pallet ${palletNumero}: ya tiene un tipo de producto distinto (${lineaExistente.tipoProducto}). No se pueden mezclar tipos de producto en un mismo pallet.`
    );
  }
}

type LineaDestino = {
  palletAsignado: string;
  tipoBandejaId: string;
  tipoProducto: string;
  cantidadBandejas: number;
};

// Agrupa las líneas por destino: pallets nuevos (identificados por un id
// temporal generado en el cliente) y pallets físicos ya existentes.
export function agruparPorDestino<T extends LineaDestino>(
  lineasCalculadas: T[]
): { gruposNuevo: Map<string, T[]>; gruposExistente: Map<string, T[]> } {
  const gruposNuevo = new Map<string, T[]>();
  const gruposExistente = new Map<string, T[]>();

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
    validarUniformidadEnGrupo(lineas);
    const total = lineas.reduce((acc, l) => acc + l.cantidadBandejas, 0);
    if (total > CAPACIDAD_MAXIMA_BANDEJAS_POR_PALLET) {
      throw new ErrorValidacion(`Un pallet nuevo no puede superar ${CAPACIDAD_MAXIMA_BANDEJAS_POR_PALLET} bandejas.`);
    }
  }

  return { gruposNuevo, gruposExistente };
}

export function sumarPesos<
  T extends { cantidadBandejas: number; pesoBrutoTotalKg: number; pesoTaraTotalKg: number; pesoNetoKg: number },
>(lineas: T[]) {
  return {
    bandejas: lineas.reduce((acc, l) => acc + l.cantidadBandejas, 0),
    bruto: lineas.reduce((acc, l) => acc + l.pesoBrutoTotalKg, 0),
    tara: lineas.reduce((acc, l) => acc + l.pesoTaraTotalKg, 0),
    neto: lineas.reduce((acc, l) => acc + l.pesoNetoKg, 0),
  };
}
