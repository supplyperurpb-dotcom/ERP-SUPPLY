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

// Solo estas dimensiones tiene sentido desglosar acá ("por mercado" / "por
// semana" / "por etiqueta" / "por formato" / "por variedad", ver pestañas
// del Dashboard de Liquidaciones) — no reusa CampoDimension de
// lib/facturacion-exportacion.ts porque esa NO incluye "label" (acá sí
// hace falta).
export type CampoLiquidacionDimension = "market" | "label" | "format" | "variety";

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

export type FilaDetalleLiquidacion = {
  fecha: Date;
  po: string;
  mercado: string;
  formato: string;
  etiqueta: string;
  kg: number;
  /** valor/kg liquidado de esta línea. */
  precio: number;
  /** valor/kg FACTURADO de esta línea (invoicedAmount/netWeight) — para
   * comparar contra `precio` (liquidado). */
  precioFacturado: number;
  /** precio (liquidado) - precioFacturado — negativo = se liquidó más
   * barato de lo facturado (pérdida), positivo = ganancia. Mismo criterio
   * de signo que calcularImpactoLiquidacion (Dashboard Exportaciones). */
  diferenciaPorKg: number;
  /** diferenciaPorKg * kg (liquidados) — pedido explícito: "Impacto
   * (diferencia x kg liquidados)". */
  impactoUsd: number;
  /** diferenciaPorKg / precioFacturado * 100 — % que representa la
   * diferencia sobre el precio facturado. null si no hay precio facturado. */
  diferenciaPct: number | null;
  valor: number;
};

// Detalle línea por línea de lo ya LIQUIDADO — pedido explícito: sin
// columna de Factura (ese dato no vive en facturacion_exportacion), con
// Formato y el impacto de precio (facturado vs liquidado) de cada línea.
// Más reciente primero.
export function obtenerDetalleLiquidaciones(filas: FilaFacturacion[]): FilaDetalleLiquidacion[] {
  return filas
    .filter((f) => f.settlementStatus === "LIQUIDADO")
    .map((f) => {
      const precio = f.netKilosLiquidated > 0 ? f.cifLiquidatedTariffs / f.netKilosLiquidated : 0;
      const precioFacturado = f.netWeight > 0 ? f.invoicedAmount / f.netWeight : 0;
      const diferenciaPorKg = precio - precioFacturado;
      return {
        fecha: f.dispatchDate,
        po: f.po,
        mercado: f.market,
        formato: f.format,
        etiqueta: f.label,
        kg: f.netKilosLiquidated,
        precio,
        precioFacturado,
        diferenciaPorKg,
        impactoUsd: diferenciaPorKg * f.netKilosLiquidated,
        diferenciaPct: precioFacturado > 0 ? (diferenciaPorKg / precioFacturado) * 100 : null,
        valor: f.cifLiquidatedTariffs,
      };
    })
    .sort((a, b) => b.fecha.getTime() - a.fecha.getTime());
}
