"use client";

import { useMemo, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FiltroRangoFecha } from "@/components/shared/filtro-rango-fecha";
import {
  filtrarLiquidaciones,
  calcularKpisLiquidaciones,
  calcularLiquidacionPorDimension,
  calcularEvolucionSemanalLiquidado,
  obtenerDetalleLiquidaciones,
  type FiltrosLiquidaciones,
} from "@/lib/comex/dashboard-liquidaciones";
import type { FilaFacturacion } from "@/lib/facturacion-exportacion";
import { KpiLiquidacionesCards } from "./kpi-liquidaciones-cards";
import { LiquidacionDimensionSection } from "./liquidacion-dimension-section";
import { EvolucionLiquidacionChart } from "./evolucion-liquidacion-chart";
import { DetalleLiquidacionesTabla } from "./detalle-liquidaciones-tabla";

export function LiquidacionesView({ filas }: { filas: FilaFacturacion[] }) {
  const [filtros, setFiltros] = useState<FiltrosLiquidaciones>({});
  const filasFiltradas = useMemo(() => filtrarLiquidaciones(filas, filtros), [filas, filtros]);

  const kpis = useMemo(() => calcularKpisLiquidaciones(filasFiltradas), [filasFiltradas]);
  const porMercado = useMemo(() => calcularLiquidacionPorDimension(filasFiltradas, "market"), [filasFiltradas]);
  const porEtiqueta = useMemo(() => calcularLiquidacionPorDimension(filasFiltradas, "label"), [filasFiltradas]);
  const evolucionSemanal = useMemo(() => calcularEvolucionSemanalLiquidado(filasFiltradas), [filasFiltradas]);
  const detalle = useMemo(() => obtenerDetalleLiquidaciones(filasFiltradas), [filasFiltradas]);

  if (filas.length === 0) {
    return <p className="text-sm text-muted-foreground">Todavía no hay datos importados en Resumen de Exportaciones.</p>;
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 pt-6">
          <FiltroRangoFecha
            desde={filtros.fechaDesde ?? ""}
            hasta={filtros.fechaHasta ?? ""}
            label="Rango de fechas (despacho)"
            onChange={({ desde, hasta }) => setFiltros({ fechaDesde: desde || undefined, fechaHasta: hasta || undefined })}
          />
          <Button type="button" variant="outline" size="sm" onClick={() => setFiltros({})}>
            Limpiar filtros
          </Button>
        </CardContent>
      </Card>

      <KpiLiquidacionesCards kpis={kpis} />

      <Tabs defaultValue="mercado">
        <TabsList>
          <TabsTrigger value="mercado">Por mercado</TabsTrigger>
          <TabsTrigger value="semana">Por semana</TabsTrigger>
          <TabsTrigger value="etiqueta">Por etiqueta</TabsTrigger>
        </TabsList>
        <TabsContent value="mercado">
          <LiquidacionDimensionSection titulo="Liquidaciones por mercado" nombreColumna="Mercado" filas={porMercado} />
        </TabsContent>
        <TabsContent value="semana">
          <EvolucionLiquidacionChart puntos={evolucionSemanal} />
        </TabsContent>
        <TabsContent value="etiqueta">
          <LiquidacionDimensionSection titulo="Liquidaciones por etiqueta" nombreColumna="Etiqueta" filas={porEtiqueta} />
        </TabsContent>
      </Tabs>

      <DetalleLiquidacionesTabla filas={detalle} />
    </div>
  );
}
