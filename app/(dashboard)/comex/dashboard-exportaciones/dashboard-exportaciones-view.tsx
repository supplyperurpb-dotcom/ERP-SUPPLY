"use client";

import { useMemo, useState } from "react";
import {
  filtrarFacturacion,
  calcularKpis,
  agruparPorDimension,
  calcularEvolucionPrecioSemanal,
  calcularParticipacion,
  calcularParticipacionLiquidado,
  calcularParticipacionPorValor,
  calcularParticipacionLiquidadoPorValor,
  obtenerOpcionesFiltro,
  calcularExportacionesPorVariedadYMercado,
  calcularExportacionesPorVariedadYTipo,
  calcularExportacionesPorVariedadYEtiquetaPremium,
  calcularEmbarquesCombinadoPorSemana,
  calcularKgPorSemanaYCampo,
  calcularResumenPorEstado,
  calcularPorLiquidar,
  calcularImpactoLiquidacion,
  aplicarProyeccionCierre,
  calcularCierreProyectado,
  type FilaFacturacion,
  type FiltrosFacturacion,
} from "@/lib/facturacion-exportacion";
import { KpiCards } from "./kpi-cards";
import { PorLiquidarCard } from "./por-liquidar-card";
import { PremiumConvencionalCard } from "./premium-convencional-card";
import { EstadoResumenCards } from "./estado-resumen-cards";
import { FiltrosBar } from "./filtros-bar";
import { DimensionBreakdownChart } from "./dimension-breakdown-chart";
import { EvolucionPrecioChart } from "./evolucion-precio-chart";
import { ImpactoLiquidacionCard } from "./impacto-liquidacion-card";
import { StackedBarChart } from "./stacked-bar-chart";
import { VariedadMercadoChart } from "./variedad-mercado-chart";
import { VariedadTipoChart } from "./variedad-tipo-chart";
import { VariedadEtiquetaPremiumChart } from "./variedad-etiqueta-premium-chart";

export function DashboardExportacionesView({ filas }: { filas: FilaFacturacion[] }) {
  const opciones = useMemo(() => obtenerOpcionesFiltro(filas), [filas]);

  const [filtros, setFiltros] = useState<FiltrosFacturacion>({});
  const filasFiltradas = useMemo(() => filtrarFacturacion(filas, filtros), [filas, filtros]);

  const kpis = useMemo(() => calcularKpis(filasFiltradas), [filasFiltradas]);
  const porLiquidar = useMemo(() => calcularPorLiquidar(filasFiltradas), [filasFiltradas]);
  const participacionTipo = useMemo(() => calcularParticipacion(filasFiltradas, "type"), [filasFiltradas]);
  const participacionTipoLiquidado = useMemo(() => calcularParticipacionLiquidado(filasFiltradas, "type"), [filasFiltradas]);
  const participacionTipoValor = useMemo(() => calcularParticipacionPorValor(filasFiltradas, "type"), [filasFiltradas]);
  const participacionTipoLiquidadoValor = useMemo(
    () => calcularParticipacionLiquidadoPorValor(filasFiltradas, "type"),
    [filasFiltradas]
  );
  const porDestino = useMemo(() => agruparPorDimension(filasFiltradas, "destinationCountry"), [filasFiltradas]);
  const porMercado = useMemo(() => agruparPorDimension(filasFiltradas, "market"), [filasFiltradas]);
  const porOrigen = useMemo(() => agruparPorDimension(filasFiltradas, "originPort"), [filasFiltradas]);
  const porFormato = useMemo(() => agruparPorDimension(filasFiltradas, "format"), [filasFiltradas]);
  const evolucionPrecioSemanal = useMemo(() => calcularEvolucionPrecioSemanal(filasFiltradas), [filasFiltradas]);

  // Filtro de Mercado propio del cuadro de Impacto de Liquidación (pedido
  // explícito, 2026-12-29): independiente del filtro global de Mercado de
  // FiltrosBar, para acotar solo esta tabla sin perder los demás cuadros.
  const [mercadoImpacto, setMercadoImpacto] = useState<string | null>(null);
  const filasImpacto = useMemo(
    () => (mercadoImpacto === null ? filasFiltradas : filasFiltradas.filter((f) => f.market === mercadoImpacto)),
    [filasFiltradas, mercadoImpacto]
  );
  const impactoLiquidacion = useMemo(() => calcularImpactoLiquidacion(filasImpacto), [filasImpacto]);

  const exportacionesPorVariedadYMercado = useMemo(
    () => calcularExportacionesPorVariedadYMercado(filasFiltradas),
    [filasFiltradas]
  );
  const exportacionesPorVariedadYTipo = useMemo(() => calcularExportacionesPorVariedadYTipo(filasFiltradas), [filasFiltradas]);
  const exportacionesPorVariedadYEtiquetaPremium = useMemo(
    () => calcularExportacionesPorVariedadYEtiquetaPremium(filasFiltradas),
    [filasFiltradas]
  );
  const embarquesCombinadoPorSemana = useMemo(() => calcularEmbarquesCombinadoPorSemana(filasFiltradas), [filasFiltradas]);
  const kgPorSemanaTipoBase = useMemo(() => calcularKgPorSemanaYCampo(filasFiltradas, "type"), [filasFiltradas]);
  const kgPorSemanaTipo = useMemo(
    () => ({ ...kgPorSemanaTipoBase, puntos: aplicarProyeccionCierre(kgPorSemanaTipoBase.puntos, kgPorSemanaTipoBase.series) }),
    [kgPorSemanaTipoBase]
  );
  const cierreProyectado = useMemo(() => calcularCierreProyectado(kgPorSemanaTipo.puntos), [kgPorSemanaTipo]);

  // Resumen rápido de contenedores (arribados vs. en agua).
  const resumenEstado = useMemo(() => calcularResumenPorEstado(filasFiltradas), [filasFiltradas]);

  if (filas.length === 0) {
    return <p className="text-sm text-muted-foreground">Todavía no hay datos importados. Corre el script de importación.</p>;
  }

  return (
    <div className="space-y-6">
      <FiltrosBar filtros={filtros} opciones={opciones} onChange={setFiltros} onLimpiar={() => setFiltros({})} />

      <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[1.15fr_1.15fr_1fr_1fr]">
        <KpiCards kpis={kpis} />
        <div className="lg:col-span-2">
          <PorLiquidarCard datos={porLiquidar} />
        </div>
      </div>

      <div className="space-y-2">
        <h2 className="text-lg font-semibold">Premium vs Convencional (Según Kg)</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <PremiumConvencionalCard titulo="Kg Facturados" datos={participacionTipo} variante="facturado" />
          <PremiumConvencionalCard titulo="Kg Liquidados" datos={participacionTipoLiquidado} variante="liquidado" />
        </div>
      </div>

      <div className="space-y-2">
        <h2 className="text-lg font-semibold">Premium vs Convencional (Según Valorizado)</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <PremiumConvencionalCard titulo="Valorizado Facturado" datos={participacionTipoValor} variante="facturado" />
          <PremiumConvencionalCard titulo="Valorizado Liquidado" datos={participacionTipoLiquidadoValor} variante="liquidado" />
        </div>
      </div>

      <EstadoResumenCards resumen={resumenEstado} />

      <EvolucionPrecioChart
        titulo="Evolución semanal de precios"
        descripcion="PU CIF Facturado vs PU CIF Liquidado"
        puntos={evolucionPrecioSemanal}
      />

      <ImpactoLiquidacionCard
        resumen={impactoLiquidacion}
        mercados={opciones.markets}
        mercado={mercadoImpacto}
        onMercadoChange={setMercadoImpacto}
      />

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
        <DimensionBreakdownChart titulo="Kg exportados por formato" filas={porFormato} mostrarEmbarques={false} />
        <DimensionBreakdownChart titulo="Kg exportados por mercado" filas={porMercado} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <DimensionBreakdownChart titulo="Kg exportados por puerto de origen" filas={porOrigen} />
        <DimensionBreakdownChart titulo="Kg exportados por puerto de destino" filas={porDestino} />
      </div>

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

      <VariedadTipoChart titulo="Kg exportados por variedad, según tipo" datos={exportacionesPorVariedadYTipo} />

      <VariedadEtiquetaPremiumChart
        titulo="Mezcla de etiquetas Premium por variedad"
        datos={exportacionesPorVariedadYEtiquetaPremium}
      />

      <VariedadMercadoChart titulo="Kg exportados por variedad, según mercado" datos={exportacionesPorVariedadYMercado} />
    </div>
  );
}
