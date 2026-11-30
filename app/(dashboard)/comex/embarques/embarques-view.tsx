"use client";

import { useMemo } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { agruparPorDimension, calcularEmbarquesCombinadoPorSemana, calcularResumenPorEstado, type FilaFacturacion } from "@/lib/facturacion-exportacion";
import { calcularKpisEmbarques, obtenerDetalleEmbarques, type LogisticaEmbarque } from "@/lib/comex/dashboard-embarques";
import { StackedBarChart } from "../dashboard-exportaciones/stacked-bar-chart";
import { EstadoResumenCards } from "../dashboard-exportaciones/estado-resumen-cards";
import { KpiEmbarquesCards } from "./kpi-embarques-cards";
import { MercadoEmbarquesSection } from "./mercado-embarques-section";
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
  const embarquesCombinadoPorSemana = useMemo(() => calcularEmbarquesCombinadoPorSemana(filas), [filas]);
  const resumenEstado = useMemo(() => calcularResumenPorEstado(filas), [filas]);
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
          <TabsTrigger value="estado">Por estado</TabsTrigger>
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
          <MercadoEmbarquesSection filas={porMercado} />
        </TabsContent>
        <TabsContent value="estado">
          <EstadoResumenCards resumen={resumenEstado} />
        </TabsContent>
      </Tabs>

      <DetalleEmbarquesTabla filas={detalle} />
    </div>
  );
}
