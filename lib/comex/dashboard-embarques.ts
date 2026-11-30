// Capa de datos pura para el Dashboard de Embarques (pedido explícito,
// 2026-11-30): los KPIs y las pestañas (Por semana/mercado/estado) reusan
// el mismo FilaFacturacion/facturacion_exportacion de Resumen de
// Exportaciones y Liquidaciones (ver lib/facturacion-exportacion.ts) — así
// los totales de los 3 dashboards de COMEX siempre cuadran entre sí. Por
// eso "Contenedores" y "Vuelos" se definen como conteo de PO despachadas
// por transportMode (pedido explícito), no como un conteo real de
// contenedores/vuelos (ese dato no vive en facturacion_exportacion).
//
// El Detalle de embarques sí necesita Naviera/Contenedor/BL/ETD/ETA/ATA,
// que tampoco viven en facturacion_exportacion — esos campos solo existen
// en HistoricalBilling.datosOriginales (el JSON con las 130 columnas
// originales del Excel, ver prisma/schema.prisma). extraerLogisticaEmbarque
// los saca de ahí; se cruzan por PO en el Server Component (page.tsx), ya
// que HistoricalBilling es una tabla aparte.

import type { FilaFacturacion } from "@/lib/facturacion-exportacion";

export type KpisEmbarques = {
  /** Total neto embarcado (netWeight), sin importar si ya se liquidó. */
  kgEmbarcado: number;
  /** PO distintas con transportMode MARITIMO (pedido explícito: "cantidad de PO marítimas despachadas"). */
  contenedores: number;
  /** PO distintas con transportMode AEREO (pedido explícito: "cantidad de PO despachadas vía aérea"). */
  vuelos: number;
  /** PO distintas con statusEmbarque EN TRANSITO. */
  enTransito: number;
};

export function calcularKpisEmbarques(filas: FilaFacturacion[]): KpisEmbarques {
  const kgEmbarcado = filas.reduce((acc, f) => acc + f.netWeight, 0);
  const posMaritimas = new Set(filas.filter((f) => f.transportMode === "MARITIMO").map((f) => f.po));
  const posAereas = new Set(filas.filter((f) => f.transportMode === "AEREO").map((f) => f.po));
  const posEnTransito = new Set(filas.filter((f) => f.statusEmbarque === "EN TRANSITO").map((f) => f.po));
  return {
    kgEmbarcado,
    contenedores: posMaritimas.size,
    vuelos: posAereas.size,
    enTransito: posEnTransito.size,
  };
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
