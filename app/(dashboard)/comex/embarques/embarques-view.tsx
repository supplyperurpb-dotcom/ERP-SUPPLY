"use client";

import { useMemo } from "react";
import { agruparPorDimension, calcularEmbarquesCombinadoPorSemana, type FilaFacturacion } from "@/lib/facturacion-exportacion";
import { calcularKpisEmbarques, obtenerDetalleEmbarques, type LogisticaEmbarque } from "@/lib/comex/dashboard-embarques";
import { colorBadgeMercado, colorBadgeEtiqueta, colorBadgeFormato } from "../liquidaciones/badge-colores";
import { StackedBarChart } from "../dashboard-exportaciones/stacked-bar-chart";
import { KpiEmbarquesCards } from "./kpi-embarques-cards";
import { DimensionEmbarquesSection } from "./dimension-embarques-section";
import { DetalleEmbarquesTabla } from "./detalle-embarques-tabla";

// Pedido explícito, 2026-11-30: se quitan las pestañas Por mercado/
// etiqueta/formato — el gráfico de "Por semana" queda fijo (siempre
// visible) y debajo van las 4 tarjetas (mercado/etiqueta/formato/variedad)
// en una grilla 2x2, todas con el mismo layout "apilado" (gráfico + tabla
// en una sola tarjeta, ver DimensionEmbarquesSection).
export function EmbarquesView({
  filas,
  logisticaPorPo,
}: {
  filas: FilaFacturacion[];
  logisticaPorPo: Record<string, LogisticaEmbarque>;
}) {
  const kpis = useMemo(() => calcularKpisEmbarques(filas), [filas]);
  const porMercado = useMemo(() => agruparPorDimension(filas, "market"), [filas]);
  const porEtiqueta = useMemo(() => agruparPorDimension(filas, "label"), [filas]);
  const porFormato = useMemo(() => agruparPorDimension(filas, "format"), [filas]);
  const porVariedad = useMemo(() => agruparPorDimension(filas, "variety"), [filas]);
  const embarquesCombinadoPorSemana = useMemo(() => calcularEmbarquesCombinadoPorSemana(filas), [filas]);
  const detalle = useMemo(() => obtenerDetalleEmbarques(filas, logisticaPorPo), [filas, logisticaPorPo]);

  if (filas.length === 0) {
    return <p className="text-sm text-muted-foreground">Todavía no hay datos importados en Resumen de Exportaciones.</p>;
  }

  return (
    <div className="space-y-6">
      <KpiEmbarquesCards kpis={kpis} />

      <StackedBarChart
        titulo="Estatus de Arribos por Semana"
        puntos={embarquesCombinadoPorSemana.puntos}
        series={embarquesCombinadoPorSemana.series}
        etiquetaSerie={(s) => (s === "ARRIBADO" ? "Arribado" : s === "EN TRANSITO" ? "En tránsito" : s)}
        ocultarPorcentaje
        formatearCategoria={(c) => `W${c}`}
        bordeSuperiorPx={8}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <DimensionEmbarquesSection
          titulo="Embarques por mercado"
          nombreColumna="Mercado"
          filas={porMercado}
          colorPara={colorBadgeMercado}
          layout="apilado"
        />
        <DimensionEmbarquesSection
          titulo="Embarques por etiqueta"
          nombreColumna="Etiqueta"
          filas={porEtiqueta}
          colorPara={colorBadgeEtiqueta}
          layout="apilado"
        />
        <DimensionEmbarquesSection
          titulo="Embarques por formato"
          nombreColumna="Formato"
          filas={porFormato}
          colorPara={colorBadgeFormato}
          layout="apilado"
        />
        <DimensionEmbarquesSection titulo="Embarques por variedad" nombreColumna="Variedad" filas={porVariedad} layout="apilado" />
      </div>

      <DetalleEmbarquesTabla filas={detalle} />
    </div>
  );
}
