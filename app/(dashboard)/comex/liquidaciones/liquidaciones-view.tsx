"use client";

import { useMemo, useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  calcularKpisLiquidaciones,
  calcularLiquidacionPorDimension,
  obtenerDetalleLiquidaciones,
} from "@/lib/comex/dashboard-liquidaciones";
import { calcularEvolucionPrecioSemanal, kgLiquidadoValido, type FilaFacturacion } from "@/lib/facturacion-exportacion";
import { colorBadgeMercado, colorBadgeEtiqueta, colorBadgeFormato, colorBadgeVariedad } from "./badge-colores";
import { KpiLiquidacionesCards } from "./kpi-liquidaciones-cards";
import { LiquidacionDimensionSection } from "./liquidacion-dimension-section";
import { EvolucionPrecioChart } from "../dashboard-exportaciones/evolucion-precio-chart";
import { DetalleLiquidacionesTabla } from "./detalle-liquidaciones-tabla";

const TODAS = "__todas__";

export function LiquidacionesView({ filas }: { filas: FilaFacturacion[] }) {
  // Semana de arribo (weekAta) — pedido explícito: solo acota Por mercado/
  // Por etiqueta/Por formato, no los KPIs, ni Por semana, ni el Detalle.
  const [semanaArribo, setSemanaArribo] = useState<number | null>(null);
  // Solo semanas con algo ya LIQUIDADO (pedido explícito) — una semana con
  // filas pendientes nada más no aporta nada a Por mercado/etiqueta/formato
  // (esas tablas solo cuentan kg liquidado) y no debería listarse.
  const semanasArribo = useMemo(
    () =>
      [...new Set(filas.filter((f) => kgLiquidadoValido(f) > 0).map((f) => f.weekAta).filter((w): w is number => w !== null))].sort(
        (a, b) => a - b
      ),
    [filas]
  );
  const filasPorArribo = useMemo(
    () => (semanaArribo === null ? filas : filas.filter((f) => f.weekAta === semanaArribo)),
    [filas, semanaArribo]
  );

  // Tipo de exportación (transportMode) — pedido explícito: acota Por
  // semana/Por mercado/Por etiqueta/Por formato (no Por variedad, no los
  // KPIs ni el Detalle). Se combina con Semana de arribo donde ambas
  // aplican; Por semana no usa Semana de arribo, así que ahí se filtra
  // directo sobre `filas`.
  const [tipoExportacion, setTipoExportacion] = useState<"MARITIMO" | "AEREO" | null>(null);
  const filasPorArriboYTipo = useMemo(
    () => (tipoExportacion === null ? filasPorArribo : filasPorArribo.filter((f) => f.transportMode === tipoExportacion)),
    [filasPorArribo, tipoExportacion]
  );
  const filasPorTipo = useMemo(
    () => (tipoExportacion === null ? filas : filas.filter((f) => f.transportMode === tipoExportacion)),
    [filas, tipoExportacion]
  );

  const kpis = useMemo(() => calcularKpisLiquidaciones(filas), [filas]);
  const porMercado = useMemo(() => calcularLiquidacionPorDimension(filasPorArriboYTipo, "market"), [filasPorArriboYTipo]);
  const porEtiqueta = useMemo(() => calcularLiquidacionPorDimension(filasPorArriboYTipo, "label"), [filasPorArriboYTipo]);
  const porFormato = useMemo(() => calcularLiquidacionPorDimension(filasPorArriboYTipo, "format"), [filasPorArriboYTipo]);
  const porVariedad = useMemo(() => calcularLiquidacionPorDimension(filasPorArribo, "variety"), [filasPorArribo]);
  const evolucionPrecioSemanal = useMemo(() => calcularEvolucionPrecioSemanal(filasPorTipo), [filasPorTipo]);
  const detalle = useMemo(() => obtenerDetalleLiquidaciones(filas), [filas]);

  if (filas.length === 0) {
    return <p className="text-sm text-muted-foreground">Todavía no hay datos importados en Resumen de Exportaciones.</p>;
  }

  return (
    <div className="space-y-6">
      <KpiLiquidacionesCards kpis={kpis} />

      <Tabs defaultValue="semana">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="semana">Por semana</TabsTrigger>
            <TabsTrigger value="mercado">Por mercado</TabsTrigger>
            <TabsTrigger value="etiqueta">Por etiqueta</TabsTrigger>
            <TabsTrigger value="formato">Por formato</TabsTrigger>
            <TabsTrigger value="variedad">Por variedad</TabsTrigger>
          </TabsList>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <Label className="whitespace-nowrap text-sm text-muted-foreground">Semana de arribo</Label>
              <Select
                value={semanaArribo === null ? TODAS : String(semanaArribo)}
                onValueChange={(v) => setSemanaArribo(v === TODAS ? null : Number(v))}
              >
                <SelectTrigger className="w-40">
                  <SelectValue placeholder="Semana de arribo" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={TODAS}>Todas las semanas</SelectItem>
                  {semanasArribo.map((s) => (
                    <SelectItem key={s} value={String(s)}>
                      Semana {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-2">
              <Label className="whitespace-nowrap text-sm text-muted-foreground">Tipo de Exportación</Label>
              <Select
                value={tipoExportacion ?? TODAS}
                onValueChange={(v) => setTipoExportacion(v === TODAS ? null : (v as "MARITIMO" | "AEREO"))}
              >
                <SelectTrigger className="w-40">
                  <SelectValue placeholder="Tipo de Exportación" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={TODAS}>Todos</SelectItem>
                  <SelectItem value="MARITIMO">Marítimo</SelectItem>
                  <SelectItem value="AEREO">Aéreo</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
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
          <LiquidacionDimensionSection
            titulo="Liquidaciones por formato"
            nombreColumna="Formato"
            filas={porFormato}
            colorPara={colorBadgeFormato}
          />
        </TabsContent>
        <TabsContent value="variedad">
          <LiquidacionDimensionSection
            titulo="Liquidaciones por variedad"
            nombreColumna="Variedad"
            filas={porVariedad}
            colorPara={colorBadgeVariedad}
          />
        </TabsContent>
      </Tabs>

      <DetalleLiquidacionesTabla filas={detalle} />
    </div>
  );
}
