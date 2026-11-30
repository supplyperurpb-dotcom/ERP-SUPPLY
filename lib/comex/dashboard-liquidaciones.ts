// Capa de datos pura para el Dashboard de Liquidaciones (pedido explícito,
// 2026-11-29): reusa el mismo FilaFacturacion/facturacion_exportacion del
// Dashboard Exportaciones (ver lib/facturacion-exportacion.ts), pero solo
// mira lo ya LIQUIDADO (kgLiquidadoValido/valorLiquidadoValido), nunca lo
// facturado/pendiente. No sabe nada de React: los componentes visuales solo
// reciben el resultado ya calculado por estas funciones.

import {
  kgLiquidadoValido,
  valorLiquidadoValido,
  calcularPorLiquidar,
  type FilaFacturacion,
} from "@/lib/facturacion-exportacion";

// Solo estas 2 dimensiones tiene sentido desglosar acá ("por mercado" / "por
// etiqueta", ver pestañas del Dashboard de Liquidaciones) — no reusa
// CampoDimension de lib/facturacion-exportacion.ts porque esa NO incluye
// "label" (acá sí hace falta).
export type CampoLiquidacionDimension = "market" | "label";

export type FiltrosLiquidaciones = {
  /** "YYYY-MM-DD", inclusive — sobre dispatchDate. */
  fechaDesde?: string;
  /** "YYYY-MM-DD", inclusive — sobre dispatchDate. */
  fechaHasta?: string;
};

function fechaISO(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function filtrarLiquidaciones(filas: FilaFacturacion[], filtros: FiltrosLiquidaciones): FilaFacturacion[] {
  return filas.filter((f) => {
    const fecha = fechaISO(f.dispatchDate);
    if (filtros.fechaDesde && fecha < filtros.fechaDesde) return false;
    if (filtros.fechaHasta && fecha > filtros.fechaHasta) return false;
    return true;
  });
}

export type KpisLiquidaciones = {
  kgLiquidado: number;
  valorLiquidado: number;
  /** valorLiquidado / kgLiquidado, 0 si no hay kg liquidado. */
  precioPromedio: number;
  /** Pedido explícito, 2026-11-29: reemplaza el conteo de liquidaciones —
   * mismo cálculo que "Kg Facturados por Liquidar" del Dashboard
   * Exportaciones (ver calcularPorLiquidar): kg facturado - kg liquidado,
   * valorizado al PU CIF FACTURADO (no al precio de liquidación). */
  saldoPorLiquidarUsd: number;
};

export function calcularKpisLiquidaciones(filas: FilaFacturacion[]): KpisLiquidaciones {
  let kgLiquidado = 0;
  let valorLiquidado = 0;
  for (const f of filas) {
    kgLiquidado += kgLiquidadoValido(f);
    valorLiquidado += valorLiquidadoValido(f);
  }
  return {
    kgLiquidado,
    valorLiquidado,
    precioPromedio: kgLiquidado > 0 ? valorLiquidado / kgLiquidado : 0,
    saldoPorLiquidarUsd: calcularPorLiquidar(filas).valor,
  };
}

export type FilaLiquidacionDimension = {
  etiqueta: string;
  kg: number;
  valor: number;
  /** valor/kg de esta etiqueta, null si no tiene kg liquidado. */
  puCif: number | null;
  /** % que representa sobre el total de kg liquidado del conjunto filtrado. */
  participacionPct: number;
};

// Agrupa kg/valor LIQUIDADO por mercado o etiqueta, de mayor a menor kg —
// para el gráfico de barras y la tabla de "Liquidaciones por mercado/por
// etiqueta". Solo incluye grupos con algo ya liquidado (kg > 0): un mercado
// que solo tiene facturado pendiente no es una "liquidación".
export function calcularLiquidacionPorDimension(
  filas: FilaFacturacion[],
  campo: CampoLiquidacionDimension
): FilaLiquidacionDimension[] {
  const mapa = new Map<string, { kg: number; valor: number }>();
  for (const f of filas) {
    const etiqueta = f[campo];
    const actual = mapa.get(etiqueta) ?? { kg: 0, valor: 0 };
    actual.kg += kgLiquidadoValido(f);
    actual.valor += valorLiquidadoValido(f);
    mapa.set(etiqueta, actual);
  }
  const totalKg = [...mapa.values()].reduce((acc, t) => acc + t.kg, 0);
  return [...mapa.entries()]
    .filter(([, t]) => t.kg > 0)
    .map(([etiqueta, t]) => ({
      etiqueta,
      kg: t.kg,
      valor: t.valor,
      puCif: t.kg > 0 ? t.valor / t.kg : null,
      participacionPct: totalKg > 0 ? (t.kg / totalKg) * 100 : 0,
    }))
    .sort((a, b) => b.kg - a.kg);
}

export type PuntoEvolucionLiquidado = { semana: number; kgLiquidado: number };

// Kg liquidado por semana de despacho (mismo dispWeek que el resto del
// dashboard) — para "Evolución semanal de liquidaciones". Recorre todas las
// filas (no solo las LIQUIDADO) para que el eje de semanas no tenga huecos;
// kgLiquidadoValido ya devuelve 0 para lo que todavía no está liquidado.
export function calcularEvolucionSemanalLiquidado(filas: FilaFacturacion[]): PuntoEvolucionLiquidado[] {
  const mapa = new Map<number, number>();
  for (const f of filas) {
    mapa.set(f.dispWeek, (mapa.get(f.dispWeek) ?? 0) + kgLiquidadoValido(f));
  }
  return [...mapa.entries()]
    .sort(([a], [b]) => a - b)
    .map(([semana, kgLiquidado]) => ({ semana, kgLiquidado }));
}

export type FilaDetalleLiquidacion = {
  fecha: Date;
  po: string;
  mercado: string;
  etiqueta: string;
  kg: number;
  /** valor/kg de esta línea. */
  precio: number;
  valor: number;
};

// Detalle línea por línea de lo ya LIQUIDADO — pedido explícito: sin
// columna de Factura (ese dato no vive en facturacion_exportacion). Más
// reciente primero.
export function obtenerDetalleLiquidaciones(filas: FilaFacturacion[]): FilaDetalleLiquidacion[] {
  return filas
    .filter((f) => f.settlementStatus === "LIQUIDADO")
    .map((f) => ({
      fecha: f.dispatchDate,
      po: f.po,
      mercado: f.market,
      etiqueta: f.label,
      kg: f.netKilosLiquidated,
      precio: f.netKilosLiquidated > 0 ? f.cifLiquidatedTariffs / f.netKilosLiquidated : 0,
      valor: f.cifLiquidatedTariffs,
    }))
    .sort((a, b) => b.fecha.getTime() - a.fecha.getTime());
}
