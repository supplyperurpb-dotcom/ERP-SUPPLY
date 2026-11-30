"use client";

import { useMemo } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  calcularKpisLiquidaciones,
  calcularLiquidacionPorDimension,
  obtenerDetalleLiquidaciones,
} from "@/lib/comex/dashboard-liquidaciones";
import { calcularEvolucionPrecioSemanal, type FilaFacturacion } from "@/lib/facturacion-exportacion";
import { colorBadgeMercado, colorBadgeEtiqueta } from "./badge-colores";
import { KpiLiquidacionesCards } from "./kpi-liquidaciones-cards";
import { LiquidacionDimensionSection } from "./liquidacion-dimension-section";
import { EvolucionPrecioChart } from "../dashboard-exportaciones/evolucion-precio-chart";
import { DetalleLiquidacionesTabla } from "./detalle-liquidaciones-tabla";

export function LiquidacionesView({ filas }: { filas: FilaFacturacion[] }) {
  const kpis = useMemo(() => calcularKpisLiquidaciones(filas), [filas]);
  const porMercado = useMemo(() => calcularLiquidacionPorDimension(filas, "market"), [filas]);
  const porEtiqueta = useMemo(() => calcularLiquidacionPorDimension(filas, "label"), [filas]);
  const porFormato = useMemo(() => calcularLiquidacionPorDimension(filas, "format"), [filas]);
  const evolucionPrecioSemanal = useMemo(() => calcularEvolucionPrecioSemanal(filas), [filas]);
  const detalle = useMemo(() => obtenerDetalleLiquidaciones(filas), [filas]);

  if (filas.length === 0) {
    return <p className="text-sm text-muted-foreground">Todavía no hay datos importados en Resumen de Exportaciones.</p>;
  }

  return (
    <div className="space-y-6">
      <KpiLiquidacionesCards kpis={kpis} />

      <Tabs defaultValue="semana">
        <TabsList>
          <TabsTrigger value="semana">Por semana</TabsTrigger>
          <TabsTrigger value="mercado">Por mercado</TabsTrigger>
          <TabsTrigger value="etiqueta">Por etiqueta</TabsTrigger>
          <TabsTrigger value="formato">Por formato</TabsTrigger>
        </TabsList>
        <TabsContent value="semana">
          <EvolucionPrecioChart
            titulo="Evolución semanal de precios"
            descripcion="PU CIF Facturado vs PU CIF Liquidado"
            puntos={evolucionPrecioSemanal}
          />
        </TabsContent>
        <TabsContent value="mercado">
          <LiquidacionDimensionSection
            titulo="Liquidaciones por mercado"
            nombreColumna="Mercado"
            filas={porMercado}
            colorPara={colorBadgeMercado}
          />
        </TabsContent>
        <TabsContent value="etiqueta">
          <LiquidacionDimensionSection
            titulo="Liquidaciones por etiqueta"
            nombreColumna="Etiqueta"
            filas={porEtiqueta}
            colorPara={colorBadgeEtiqueta}
          />
        </TabsContent>
        <TabsContent value="formato">
          <LiquidacionDimensionSection titulo="Liquidaciones por formato" nombreColumna="Formato" filas={porFormato} />
        </TabsContent>
      </Tabs>

      <DetalleLiquidacionesTabla filas={detalle} />
    </div>
  );
}
