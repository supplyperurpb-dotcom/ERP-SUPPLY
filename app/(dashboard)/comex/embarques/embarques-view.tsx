"use client";

import { useMemo, useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  agruparPorDimension,
  calcularEmbarquesCombinadoPorSemana,
  calcularKgPorSemanaYCampo,
  aplicarProyeccionCierre,
  calcularCierreProyectado,
  type FilaFacturacion,
} from "@/lib/facturacion-exportacion";
import {
  calcularKpisEmbarques,
  calcularEmbarquePorDimension,
  obtenerDetalleEmbarques,
  type LogisticaEmbarque,
} from "@/lib/comex/dashboard-embarques";
import { colorBadgeMercado, colorBadgeEtiqueta, colorBadgeFormato, colorBadgeVariedad } from "../liquidaciones/badge-colores";
import { StackedBarChart } from "../dashboard-exportaciones/stacked-bar-chart";
import { DimensionBreakdownChart } from "../dashboard-exportaciones/dimension-breakdown-chart";
import { KpiEmbarquesCards } from "./kpi-embarques-cards";
import { DimensionEmbarquesSection } from "./dimension-embarques-section";
import { DetalleEmbarquesTabla } from "./detalle-embarques-tabla";

const TODOS = "__todos__";

export function EmbarquesView({
  filas,
  logisticaPorPo,
}: {
  filas: FilaFacturacion[];
  logisticaPorPo: Record<string, LogisticaEmbarque>;
}) {
  const kpis = useMemo(() => calcularKpisEmbarques(filas), [filas]);

  // Tipo de Exportación (transportMode) — pedido explícito: acota todas
  // las pestañas (no los KPIs de arriba ni el Detalle).
  const [tipoExportacion, setTipoExportacion] = useState<"MARITIMO" | "AEREO" | null>(null);
  const filasFiltradas = useMemo(
    () => (tipoExportacion === null ? filas : filas.filter((f) => f.transportMode === tipoExportacion)),
    [filas, tipoExportacion]
  );

  const porMercado = useMemo(() => calcularEmbarquePorDimension(filasFiltradas, "market"), [filasFiltradas]);
  const porEtiqueta = useMemo(() => calcularEmbarquePorDimension(filasFiltradas, "label"), [filasFiltradas]);
  const porVariedad = useMemo(() => calcularEmbarquePorDimension(filasFiltradas, "variety"), [filasFiltradas]);
  const porFormato = useMemo(() => calcularEmbarquePorDimension(filasFiltradas, "format"), [filasFiltradas]);
  const porPuertoOrigen = useMemo(() => agruparPorDimension(filasFiltradas, "originPort"), [filasFiltradas]);
  const porPuertoDestino = useMemo(() => agruparPorDimension(filasFiltradas, "destinationCountry"), [filasFiltradas]);
  const embarquesCombinadoPorSemana = useMemo(() => calcularEmbarquesCombinadoPorSemana(filasFiltradas), [filasFiltradas]);

  // Mismo gráfico de "Kg por Semana Según Etiqueta" (Premium/Convencional,
  // con cierre proyectado) de Resumen de Exportaciones — pedido explícito:
  // va debajo de la barra+tabla en la pestaña "Por etiqueta".
  const kgPorSemanaTipoBase = useMemo(() => calcularKgPorSemanaYCampo(filasFiltradas, "type"), [filasFiltradas]);
  const kgPorSemanaTipo = useMemo(
    () => ({ ...kgPorSemanaTipoBase, puntos: aplicarProyeccionCierre(kgPorSemanaTipoBase.puntos, kgPorSemanaTipoBase.series) }),
    [kgPorSemanaTipoBase]
  );
  const cierreProyectado = useMemo(() => calcularCierreProyectado(kgPorSemanaTipo.puntos), [kgPorSemanaTipo]);

  const detalle = useMemo(() => obtenerDetalleEmbarques(filas, logisticaPorPo), [filas, logisticaPorPo]);

  if (filas.length === 0) {
    return <p className="text-sm text-muted-foreground">Todavía no hay datos importados en Resumen de Exportaciones.</p>;
  }

  return (
    <div className="space-y-6">
      <KpiEmbarquesCards kpis={kpis} />

      <Tabs defaultValue="semana">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="semana">Por semana</TabsTrigger>
            <TabsTrigger value="mercado">Por mercado</TabsTrigger>
            <TabsTrigger value="etiqueta">Por etiqueta</TabsTrigger>
            <TabsTrigger value="variedad">Por variedad</TabsTrigger>
            <TabsTrigger value="formato">Por formato</TabsTrigger>
            <TabsTrigger value="puerto">Por Puerto</TabsTrigger>
          </TabsList>
          <div className="flex items-center gap-2">
            <Label className="whitespace-nowrap text-sm text-muted-foreground">Tipo de Exportación</Label>
            <Select
              value={tipoExportacion ?? TODOS}
              onValueChange={(v) => setTipoExportacion(v === TODOS ? null : (v as "MARITIMO" | "AEREO"))}
            >
              <SelectTrigger className="w-40">
                <SelectValue placeholder="Tipo de Exportación" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={TODOS}>Todos</SelectItem>
                <SelectItem value="MARITIMO">Marítimo</SelectItem>
                <SelectItem value="AEREO">Aéreo</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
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
        <TabsContent value="etiqueta" className="space-y-6">
          <DimensionEmbarquesSection
            titulo="Embarques por etiqueta"
            nombreColumna="Etiqueta"
            filas={porEtiqueta}
            colorPara={colorBadgeEtiqueta}
          />
          <StackedBarChart
            titulo="Kg por Semana Según Etiqueta"
            puntos={kgPorSemanaTipo.puntos}
            series={kgPorSemanaTipo.series}
            bordeSuperiorPx={8}
            actions={
              cierreProyectado && (
                <p className="text-sm text-muted-foreground">
                  Cierre proyectado:{" "}
                  <span className="font-medium text-foreground">Premium {cierreProyectado.premiumPct.toFixed(1)}%</span>
                  {" · "}
                  <span className="font-medium text-foreground">Convencional {cierreProyectado.convencionalPct.toFixed(1)}%</span>
                </p>
              )
            }
          />
        </TabsContent>
        <TabsContent value="variedad">
          <DimensionEmbarquesSection
            titulo="Embarques por variedad"
            nombreColumna="Variedad"
            filas={porVariedad}
            colorPara={colorBadgeVariedad}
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
        <TabsContent value="puerto">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <DimensionBreakdownChart titulo="Kg exportados por puerto de origen" filas={porPuertoOrigen} />
            <DimensionBreakdownChart titulo="Kg exportados por puerto de destino" filas={porPuertoDestino} />
          </div>
        </TabsContent>
      </Tabs>

      <DetalleEmbarquesTabla filas={detalle} />
    </div>
  );
}
