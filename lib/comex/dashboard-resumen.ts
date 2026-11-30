// Capa de datos pura para el Dashboard General/Resumen Ejecutivo de
// Exportaciones (pedido explícito, 2026-11-30) — reusa los mismos cálculos
// ya hechos para Resumen de Exportaciones y Liquidaciones
// (lib/facturacion-exportacion.ts), solo combinándolos distinto. No sabe
// nada de React.

import { calcularKpis, calcularPorLiquidar, valorPonderado, type FilaFacturacion } from "@/lib/facturacion-exportacion";

export type ResumenKg = {
  facturadoKg: number;
  /** Valorizado a precio de facturación (invoicedAmount). */
  facturadoValor: number;
  arribadoKg: number;
  /** Pedido explícito: mix de liquidado y facturado — cada línea ARRIBADO
   * aporta su valor liquidado si ya está LIQUIDADO, o su valor facturado
   * si todavía no (ver valorPonderado). */
  arribadoValor: number;
  liquidadoKg: number;
  /** Valorizado a precio CIF liquidado (cifLiquidatedTariffs). */
  liquidadoValor: number;
  pendienteKg: number;
  /** Valorizado a precio de facturación de cada mercado (ver calcularPorLiquidar). */
  pendienteValor: number;
};

export function calcularResumenKg(filas: FilaFacturacion[]): ResumenKg {
  const kpis = calcularKpis(filas);
  const arribadas = filas.filter((f) => f.statusEmbarque === "ARRIBADO");
  const porLiquidar = calcularPorLiquidar(filas);
  return {
    facturadoKg: kpis.netWeight,
    facturadoValor: kpis.invoicedAmount,
    arribadoKg: arribadas.reduce((acc, f) => acc + f.netWeight, 0),
    arribadoValor: arribadas.reduce((acc, f) => acc + valorPonderado(f), 0),
    liquidadoKg: kpis.netKilosLiquidated,
    liquidadoValor: kpis.cifLiquidatedTariffs,
    pendienteKg: porLiquidar.kg,
    pendienteValor: porLiquidar.valor,
  };
}

export type ResumenEconomico = {
  valorFacturado: number;
  valorLiquidado: number;
  puCifFacturado: number;
  puCifLiquidado: number;
  /** Pedido explícito: aquí "Saldo por Liquidar" es simplemente valor
   * facturado - valor liquidado (global) — DISTINTO del "Saldo por
   * liquidar" de Liquidaciones (calcularPorLiquidar), que valoriza el KG
   * pendiente al PU CIF facturado de cada mercado. Dos preguntas de
   * negocio distintas que el mockup pidió calcular cada una a su manera. */
  saldoPorLiquidarValor: number;
};

export function calcularResumenEconomico(filas: FilaFacturacion[]): ResumenEconomico {
  const kpis = calcularKpis(filas);
  return {
    valorFacturado: kpis.invoicedAmount,
    valorLiquidado: kpis.cifLiquidatedTariffs,
    puCifFacturado: kpis.netWeight > 0 ? kpis.invoicedAmount / kpis.netWeight : 0,
    puCifLiquidado: kpis.netKilosLiquidated > 0 ? kpis.cifLiquidatedTariffs / kpis.netKilosLiquidated : 0,
    saldoPorLiquidarValor: kpis.invoicedAmount - kpis.cifLiquidatedTariffs,
  };
}
