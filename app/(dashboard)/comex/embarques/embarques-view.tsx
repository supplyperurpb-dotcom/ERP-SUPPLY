"use client";

import { useMemo } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { agruparPorDimension, calcularEmbarquesCombinadoPorSemana, type FilaFacturacion } from "@/lib/facturacion-exportacion";
import { calcularKpisEmbarques, obtenerDetalleEmbarques, type LogisticaEmbarque } from "@/lib/comex/dashboard-embarques";
import { colorBadgeMercado, colorBadgeEtiqueta, colorBadgeFormato } from "../liquidaciones/badge-colores";
import { StackedBarChart } from "../dashboard-exportaciones/stacked-bar-chart";
import { KpiEmbarquesCards } from "./kpi-embarques-cards";
import { DimensionEmbarquesSection } from "./dimension-embarques-section";
import { DetalleEmbarquesTabla } from "./detalle-embarques-tabla";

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
  const embarquesCombinadoPorSemana = useMemo(() => calcularEmbarquesCombinadoPorSemana(filas), [filas]);
  const detalle = useMemo(() => obtenerDetalleEmbarques(filas, logisticaPorPo), [filas, logisticaPorPo]);

  if (filas.length === 0) {
    return <p className="text-sm text-muted-foreground">Todavía no hay datos importados en Resumen de Exportaciones.</p>;
  }

  return (
    <div className="space-y-6">
      <KpiEmbarquesCards kpis={kpis} />

      <Tabs defaultValue="semana">
        <TabsList>
          <TabsTrigger value="semana">Por semana</TabsTrigger>
          <TabsTrigger value="mercado">Por mercado</TabsTrigger>
          <TabsTrigger value="etiqueta">Por etiqueta</TabsTrigger>
          <TabsTrigger value="formato">Por formato</TabsTrigger>
        </TabsList>
        <TabsContent value="semana">
          <StackedBarChart
            titulo="Estatus de Arribos por Semana"
            puntos={embarquesCombinadoPorSemana.puntos}
            series={embarquesCombinadoPorSemana.series}
            etiquetaSerie={(s) => (s === "ARRIBADO" ? "Arribado" : s === "EN TRANSITO" ? "En tránsito" : s)}
            ocultarPorcentaje
            formatearCategoria={(c) => `W${c}`}
            bordeSuperiorPx={8}
          />
        </TabsContent>
        <TabsContent value="mercado">
          <DimensionEmbarquesSection
            titulo="Embarques por mercado"
            nombreColumna="Mercado"
            filas={porMercado}
            colorPara={colorBadgeMercado}
          />
        </TabsContent>
        <TabsContent value="etiqueta">
          <DimensionEmbarquesSection
            titulo="Embarques por etiqueta"
            nombreColumna="Etiqueta"
            filas={porEtiqueta}
            colorPara={colorBadgeEtiqueta}
          />
        </TabsContent>
        <TabsContent value="formato">
          <DimensionEmbarquesSection
            titulo="Embarques por formato"
            nombreColumna="Formato"
            filas={porFormato}
            colorPara={colorBadgeFormato}
          />
        </TabsContent>
      </Tabs>

      <DetalleEmbarquesTabla filas={detalle} />
    </div>
  );
}
