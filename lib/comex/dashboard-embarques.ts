// Capa de datos pura para el Dashboard de Embarques (pedido explícito,
// 2026-11-30): los KPIs y las pestañas (Por semana/mercado/estado) reusan
// el mismo FilaFacturacion/facturacion_exportacion de Resumen de
// Exportaciones y Liquidaciones (ver lib/facturacion-exportacion.ts) — así
// los totales de los 3 dashboards de COMEX siempre cuadran entre sí. Por
// eso "# Embarques Marítimos"/"# Embarques Aéreos" se definen como conteo
// de PO despachadas por transportMode (pedido explícito), no como un
// conteo real de contenedores/vuelos (ese dato no vive en
// facturacion_exportacion).
//
// El Detalle de embarques sí necesita Naviera/Contenedor/BL/ETD/ETA/ATA,
// que tampoco viven en facturacion_exportacion — esos campos solo existen
// en HistoricalBilling.datosOriginales (el JSON con las 130 columnas
// originales del Excel, ver prisma/schema.prisma). extraerLogisticaEmbarque
// los saca de ahí; se cruzan por PO en el Server Component (page.tsx), ya
// que HistoricalBilling es una tabla aparte.

import { valorPonderado, type FilaFacturacion } from "@/lib/facturacion-exportacion";

export type KpisEmbarques = {
  /** Total neto embarcado (netWeight), sin importar si ya se liquidó. */
  kgEmbarcado: number;
  /** Pedido explícito: TODA la valorización de Embarques es ponderada —
   * cada línea aporta su valor liquidado si ya está LIQUIDADO, o su valor
   * facturado si todavía no (ver valorPonderado). */
  valorEmbarcado: number;
  /** PO distintas con transportMode MARITIMO ("# Embarques Marítimos", pedido explícito). */
  embarquesMaritimos: number;
  /** PO distintas con transportMode AEREO ("# Embarques Aéreos", pedido explícito). */
  embarquesAereos: number;
  arribadoKg: number;
  arribadoValor: number;
  enTransitoKg: number;
  enTransitoValor: number;
};

export function calcularKpisEmbarques(filas: FilaFacturacion[]): KpisEmbarques {
  const posMaritimas = new Set(filas.filter((f) => f.transportMode === "MARITIMO").map((f) => f.po));
  const posAereas = new Set(filas.filter((f) => f.transportMode === "AEREO").map((f) => f.po));
  const arribadas = filas.filter((f) => f.statusEmbarque === "ARRIBADO");
  const enTransito = filas.filter((f) => f.statusEmbarque === "EN TRANSITO");
  return {
    kgEmbarcado: filas.reduce((acc, f) => acc + f.netWeight, 0),
    valorEmbarcado: filas.reduce((acc, f) => acc + valorPonderado(f), 0),
    embarquesMaritimos: posMaritimas.size,
    embarquesAereos: posAereas.size,
    arribadoKg: arribadas.reduce((acc, f) => acc + f.netWeight, 0),
    arribadoValor: arribadas.reduce((acc, f) => acc + valorPonderado(f), 0),
    enTransitoKg: enTransito.reduce((acc, f) => acc + f.netWeight, 0),
    enTransitoValor: enTransito.reduce((acc, f) => acc + valorPonderado(f), 0),
  };
}

export type CampoEmbarqueDimension = "market" | "label" | "format" | "variety";

export type FilaEmbarqueDimension = {
  etiqueta: string;
  kg: number;
  /** Ponderado: liquidado si ya liquidó, facturado si no (ver valorPonderado). */
  valor: number;
  /** valor/kg de esta etiqueta, null si no tiene kg. */
  puPonderado: number | null;
};

// Igual idea que agruparPorDimension (lib/facturacion-exportacion.ts), pero
// con valor PONDERADO en vez de puramente facturado — pedido explícito:
// "toda la valorización en Embarques es ponderada". Usado por las pestañas
// Por mercado/etiqueta/formato/variedad.
export function calcularEmbarquePorDimension(filas: FilaFacturacion[], campo: CampoEmbarqueDimension): FilaEmbarqueDimension[] {
  const mapa = new Map<string, { kg: number; valor: number }>();
  for (const f of filas) {
    const etiqueta = f[campo];
    const actual = mapa.get(etiqueta) ?? { kg: 0, valor: 0 };
    actual.kg += f.netWeight;
    actual.valor += valorPonderado(f);
    mapa.set(etiqueta, actual);
  }
  return [...mapa.entries()]
    .map(([etiqueta, t]) => ({ etiqueta, kg: t.kg, valor: t.valor, puPonderado: t.kg > 0 ? t.valor / t.kg : null }))
    .sort((a, b) => b.kg - a.kg);
}

export type LogisticaEmbarque = {
  naviera: string | null;
  contenedor: string | null;
  bl: string | null;
  etd: Date | null;
  eta: Date | null;
  ata: Date | null;
  /** Pedido explícito: ATA - ETD si ya arribó (hay ATA); si no, ETA - ETD (estimado). */
  ttDias: number | null;
};

function parseFechaRaw(valor: unknown): Date | null {
  if (typeof valor !== "string" || !valor.trim()) return null;
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? null : d;
}

function parseTextoRaw(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const limpio = valor.trim();
  return limpio && limpio !== "-" ? limpio : null;
}

const MS_POR_DIA = 86_400_000;

// Saca Naviera/Contenedor/BL/ETD/ETA/ATA del JSON crudo del Excel
// (HistoricalBilling.datosOriginales) y calcula el TT (Tiempo de Tránsito)
// — ver LogisticaEmbarque. `datosOriginales` llega tal cual lo entrega
// Prisma (JsonValue), por eso el cast a Record acá y no en el caller.
export function extraerLogisticaEmbarque(datosOriginales: unknown): LogisticaEmbarque {
  const d = (datosOriginales ?? {}) as Record<string, unknown>;
  const etd = parseFechaRaw(d["ETD"]);
  const eta = parseFechaRaw(d["ETA"]);
  const ata = parseFechaRaw(d["ATA"]);
  const fechaLlegada = ata ?? eta;
  const ttDias = etd && fechaLlegada ? Math.round((fechaLlegada.getTime() - etd.getTime()) / MS_POR_DIA) : null;
  return {
    naviera: parseTextoRaw(d["SHIPPING LINE/AIRLINE"]),
    contenedor: parseTextoRaw(d["CONTAINER"]),
    bl: parseTextoRaw(d["AWB/ B/L"]),
    etd,
    eta,
    ata,
    ttDias,
  };
}

const LOGISTICA_VACIA: LogisticaEmbarque = { naviera: null, contenedor: null, bl: null, etd: null, eta: null, ata: null, ttDias: null };

export type FilaDetalleEmbarque = {
  po: string;
  mercado: string;
  transportMode: string;
  statusEmbarque: string;
  kg: number;
} & LogisticaEmbarque;

// Un embarque = una PO — agrupa las líneas de cada PO (una PO puede traer
// varias variedades/formatos) sumando su kg; mercado/transporte/estado/
// logística se asumen consistentes dentro de una misma PO (se toma el de
// la primera línea, igual criterio que el resto del dashboard).
// `logisticaPorPo` sale de HistoricalBilling, cruzado por PO en page.tsx —
// una PO sin match ahí (no debería pasar, ver page.tsx) queda con "—".
export function obtenerDetalleEmbarques(
  filas: FilaFacturacion[],
  logisticaPorPo: Record<string, LogisticaEmbarque>
): FilaDetalleEmbarque[] {
  const porPo = new Map<string, FilaDetalleEmbarque>();
  for (const f of filas) {
    const actual = porPo.get(f.po) ?? {
      po: f.po,
      mercado: f.market,
      transportMode: f.transportMode,
      statusEmbarque: f.statusEmbarque,
      kg: 0,
      ...(logisticaPorPo[f.po] ?? LOGISTICA_VACIA),
    };
    actual.kg += f.netWeight;
    porPo.set(f.po, actual);
  }
  return [...porPo.values()].sort((a, b) => a.po.localeCompare(b.po));
}
