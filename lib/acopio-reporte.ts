import { prisma } from "@/lib/db/prisma";
import { rangoFechaCosecha, rangoSemanaISO } from "@/lib/utils";

export type FilaResumenRecepcion = { modulo: string; variedad: string; aprovechableKg: number; nacionalKg: number; total: number };

export type FilaStockCamara = {
  tarjaId: string;
  numeroTarja: string;
  // Correlativo propio de esta tabla (1, 2, 3...), no el número real del
  // Pallet — pedido explícito, 2026-11-28.
  numeroPallet: number;
  variedad: string;
  etiqueta: string;
  bandejas: number;
  pesoNetoKg: number;
};

// "DOTA SB" -> "SB", "DOTA PINTA" -> "PINTA" (ver FORMATOS_LINEA_PESAJE en
// lib/constants/modulos.ts): la primera palabra es el destino/marca, el
// resto es la etiqueta/formato del producto en sí — eso es lo que se
// muestra acá, no el código completo.
function etiquetaDesdeFormato(formato: string): string {
  const partes = formato.trim().split(/\s+/);
  return partes.length > 1 ? partes.slice(1).join(" ") : formato;
}

export type EstadoDespachoStockCamara = "EN_CAMARA" | "DESPACHADO";

// Stock en Cámara (pedido explícito, 2026-11-28) / Despachado (pedido
// explícito, 2026-12-15): mismo rango de fecha del reporte (`fechaCosecha`,
// por `Tarja.createdAt`) para ambos, pero separados por si la tarja ya
// quedó ligada a un Despacho (Tarja.despachoId) o no -- antes del
// 2026-12-15 las dos cosas se mostraban juntas en una sola lista.
export async function obtenerStockCamara(
  fechaCreacion?: { gte?: Date; lte?: Date },
  estadoDespacho: EstadoDespachoStockCamara = "EN_CAMARA"
): Promise<FilaStockCamara[]> {
  const tarjas = await prisma.tarja.findMany({
    where: {
      pallet: { estado: "CERRADO" },
      ...(fechaCreacion ? { createdAt: fechaCreacion } : {}),
      despachoId: estadoDespacho === "DESPACHADO" ? { not: null } : null,
    },
    include: { pallet: { include: { lineas: true } } },
    orderBy: { numero: "asc" },
  });

  return tarjas.map((t, i) => {
    // Se asume que un mismo pallet físico no mezcla variedad/formato entre
    // sus líneas (se arman por módulo/turno/variedad) — se toma la primera
    // si hubiera más de una.
    const primeraLinea = t.pallet.lineas[0];
    return {
      tarjaId: t.id,
      numeroTarja: t.numero,
      numeroPallet: i + 1,
      variedad: primeraLinea?.variedad ?? "—",
      etiqueta: primeraLinea ? etiquetaDesdeFormato(primeraLinea.formato) : "—",
      bandejas: t.pallet.cantidadBandejas,
      pesoNetoKg: Number(t.pallet.pesoNetoKg),
    };
  });
}

export type FilaDetalleRecepcion = {
  id: string;
  placa: string;
  hora: string;
  variedad: string;
  modulo: string;
  turno: string;
  kg: number;
  jabas: number;
};

export type FiltrosReporteRecepcion = {
  fechaCosecha?: { gte?: Date; lte?: Date };
  tipoOperacion?: "Exportable" | "Descarte Campo" | null;
  modulo?: string | null;
  variedad?: string | null;
};

export type DatosReporteRecepcion = {
  cantidadIngresos: number;
  kgAprovechable: number;
  jabasAprovechable: number;
  kgNacionalCampo: number;
  jabasNacionalCampo: number;
  kgRecepcionado: number;
  jabasRecepcionado: number;
  pctAprovechable: number;
  pctNacionalCampo: number;
  resumen: FilaResumenRecepcion[];
  detalle: FilaDetalleRecepcion[];
};

// Resuelve el rango de fechaCosecha a partir de los mismos 3 filtros que ya
// existían (desde/hasta, semana) más "campaña" (año de cosecha, derivado,
// no es un campo propio) — intersección de los 3, igual lógica que antes
// vivía inline en page.tsx. Compartido con la ruta de la Tarja PDF para que
// ambas vistas filtren exactamente igual.
export function resolverFechaCosechaFiltro({
  desde,
  hasta,
  semana,
  campania,
}: {
  desde?: string;
  hasta?: string;
  semana?: string;
  campania?: string;
}): { gte?: Date; lte?: Date } | undefined {
  let fechaCosecha = rangoFechaCosecha(desde, hasta);

  const [anioFiltro, semanaFiltro] = (semana ?? "").split("-").map(Number);
  if (semana && Number.isFinite(anioFiltro) && Number.isFinite(semanaFiltro)) {
    const rangoSemana = rangoSemanaISO(anioFiltro, semanaFiltro);
    fechaCosecha = {
      gte: fechaCosecha?.gte && fechaCosecha.gte > rangoSemana.gte ? fechaCosecha.gte : rangoSemana.gte,
      lte: fechaCosecha?.lte && fechaCosecha.lte < rangoSemana.lte ? fechaCosecha.lte : rangoSemana.lte,
    };
  }

  const anioCampania = Number(campania);
  if (campania && Number.isFinite(anioCampania)) {
    const rangoCampania = {
      gte: new Date(Date.UTC(anioCampania, 0, 1)),
      lte: new Date(Date.UTC(anioCampania, 11, 31, 23, 59, 59, 999)),
    };
    fechaCosecha = {
      gte: fechaCosecha?.gte && fechaCosecha.gte > rangoCampania.gte ? fechaCosecha.gte : rangoCampania.gte,
      lte: fechaCosecha?.lte && fechaCosecha.lte < rangoCampania.lte ? fechaCosecha.lte : rangoCampania.lte,
    };
  }

  return fechaCosecha;
}

// Misma lógica de datos/cálculo para Materia Prima (pestaña "Reporte
// diario"), usada tanto por el dashboard (app/(dashboard)/acopio/reporte/
// page.tsx) como por la Tarja PDF (app/api/pdf/reporte-recepcion/route.ts)
// — una sola fuente de verdad para que ambas vistas muestren siempre los
// mismos números. "Nacional Campo" acá es solo Descarte Campo (no se suma
// Industrial, que tiene su propio reporte/pestaña separado).
export async function obtenerDatosReporteRecepcion({
  fechaCosecha,
  tipoOperacion,
  modulo,
  variedad,
}: FiltrosReporteRecepcion): Promise<DatosReporteRecepcion> {
  const lineasFruta = await prisma.ingresoFrutaPallet.findMany({
    where: {
      ...(fechaCosecha ? { ingresoFruta: { fechaCosecha } } : {}),
      ...(tipoOperacion ? { tipoProducto: tipoOperacion } : {}),
      ...(modulo ? { modulo } : {}),
      ...(variedad ? { variedad } : {}),
    },
    select: {
      id: true,
      ingresoFrutaId: true,
      variedad: true,
      modulo: true,
      turno: true,
      tipoProducto: true,
      pesoNetoKg: true,
      cantidadBandejas: true,
      ingresoFruta: { select: { placaTransporte: true, horaIngreso: true } },
    },
  });

  const lineasAprovechable = lineasFruta.filter((l) => l.tipoProducto === "Exportable");
  const lineasNacionalCampo = lineasFruta.filter((l) => l.tipoProducto === "Descarte Campo");

  const kgAprovechable = lineasAprovechable.reduce((acc, l) => acc + Number(l.pesoNetoKg), 0);
  const jabasAprovechable = lineasAprovechable.reduce((acc, l) => acc + l.cantidadBandejas, 0);
  const kgNacionalCampo = lineasNacionalCampo.reduce((acc, l) => acc + Number(l.pesoNetoKg), 0);
  const jabasNacionalCampo = lineasNacionalCampo.reduce((acc, l) => acc + l.cantidadBandejas, 0);
  const kgRecepcionado = kgAprovechable + kgNacionalCampo;
  const jabasRecepcionado = jabasAprovechable + jabasNacionalCampo;
  const pctAprovechable = kgRecepcionado > 0 ? (kgAprovechable / kgRecepcionado) * 100 : 0;
  const pctNacionalCampo = kgRecepcionado > 0 ? (kgNacionalCampo / kgRecepcionado) * 100 : 0;

  const resumenPorModuloVariedad = new Map<string, FilaResumenRecepcion>();
  for (const l of lineasFruta) {
    const clave = `${l.modulo}__${l.variedad}`;
    const fila = resumenPorModuloVariedad.get(clave) ?? { modulo: l.modulo, variedad: l.variedad, aprovechableKg: 0, nacionalKg: 0, total: 0 };
    const kg = Number(l.pesoNetoKg);
    if (l.tipoProducto === "Exportable") fila.aprovechableKg += kg;
    else fila.nacionalKg += kg;
    fila.total += kg;
    resumenPorModuloVariedad.set(clave, fila);
  }
  const resumen = Array.from(resumenPorModuloVariedad.values()).sort(
    (a, b) => a.modulo.localeCompare(b.modulo) || a.variedad.localeCompare(b.variedad)
  );

  const detalle = lineasFruta
    .map((l) => ({
      id: l.id,
      placa: l.ingresoFruta.placaTransporte || "—",
      hora: l.ingresoFruta.horaIngreso || "—",
      variedad: l.variedad,
      modulo: l.modulo,
      turno: l.turno,
      kg: Number(l.pesoNetoKg),
      jabas: l.cantidadBandejas,
    }))
    .sort((a, b) => a.hora.localeCompare(b.hora));

  const cantidadIngresos = new Set(lineasFruta.map((l) => l.ingresoFrutaId)).size;

  return {
    cantidadIngresos,
    kgAprovechable,
    jabasAprovechable,
    kgNacionalCampo,
    jabasNacionalCampo,
    kgRecepcionado,
    jabasRecepcionado,
    pctAprovechable,
    pctNacionalCampo,
    resumen,
    detalle,
  };
}
