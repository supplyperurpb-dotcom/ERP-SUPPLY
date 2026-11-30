// Capa de datos pura para el Dashboard General/Resumen Ejecutivo de
// Exportaciones (pedido explícito, 2026-11-30) — reusa los mismos cálculos
// ya hechos para Resumen de Exportaciones y Liquidaciones
// (lib/facturacion-exportacion.ts), solo combinándolos distinto. No sabe
// nada de React.

import {
  calcularKpis,
  calcularResumenPorEstado,
  calcularPorLiquidar,
  type FilaFacturacion,
} from "@/lib/facturacion-exportacion";

export type FlujoExportacion = {
  facturadoKg: number;
  facturadoValor: number;
  arribadoKg: number;
  arribadoEmbarques: number;
  liquidadoKg: number;
  liquidadoValor: number;
  enTransitoKg: number;
  enTransitoPct: number;
  pendienteKg: number;
  pendientePct: number;
  /** % de kg liquidado sobre kg facturado — la barra de progreso del flujo. */
  progresoPct: number;
};

export function calcularFlujoExportacion(filas: FilaFacturacion[]): FlujoExportacion {
  const kpis = calcularKpis(filas);
  const porEstado = calcularResumenPorEstado(filas);
  const arribado = porEstado.find((e) => e.estado === "ARRIBADO");
  const enTransito = porEstado.find((e) => e.estado === "EN TRANSITO");
  const porLiquidar = calcularPorLiquidar(filas);
  return {
    facturadoKg: kpis.netWeight,
    facturadoValor: kpis.invoicedAmount,
    arribadoKg: arribado?.netWeight ?? 0,
    arribadoEmbarques: arribado?.n ?? 0,
    liquidadoKg: kpis.netKilosLiquidated,
    liquidadoValor: kpis.cifLiquidatedTariffs,
    enTransitoKg: enTransito?.netWeight ?? 0,
    enTransitoPct: kpis.netWeight > 0 ? ((enTransito?.netWeight ?? 0) / kpis.netWeight) * 100 : 0,
    pendienteKg: porLiquidar.kg,
    pendientePct: kpis.netWeight > 0 ? (porLiquidar.kg / kpis.netWeight) * 100 : 0,
    progresoPct: kpis.netWeight > 0 ? (kpis.netKilosLiquidated / kpis.netWeight) * 100 : 0,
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
