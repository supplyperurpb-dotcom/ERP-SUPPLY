"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Receipt, Ship, ChevronRight } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import {
  filtrarFacturacion,
  agruparPorDimension,
  calcularKpis,
  calcularPorLiquidar,
  calcularParticipacion,
  calcularEvolucionPrecioSemanal,
  calcularKgPorSemanaYCampo,
  aplicarProyeccionCierre,
  calcularCierreProyectado,
  type FilaFacturacion,
  type Participacion,
} from "@/lib/facturacion-exportacion";
import { PALETA_LIQUIDADO, PALETA_ARRIBADOS } from "../dashboard-exportaciones/colores";
import { KpiCards } from "../dashboard-exportaciones/kpi-cards";
import { PorLiquidarCard } from "../dashboard-exportaciones/por-liquidar-card";
import { DimensionBreakdownChart } from "../dashboard-exportaciones/dimension-breakdown-chart";
import { PremiumConvencionalCard } from "../dashboard-exportaciones/premium-convencional-card";
import { colorBadgeMercado } from "../liquidaciones/badge-colores";
import { EvolucionPreciosSimpleChart } from "./evolucion-precios-simple-chart";

const TODOS = "__todos__";

export function ResumenView({ filas }: { filas: FilaFacturacion[] }) {
  const mercados = useMemo(() => [...new Set(filas.map((f) => f.market))].sort(), [filas]);
  const [mercado, setMercado] = useState("");
  const filasFiltradas = useMemo(
    () => filtrarFacturacion(filas, { markets: mercado ? [mercado] : undefined }),
    [filas, mercado]
  );

  const kpis = useMemo(() => calcularKpis(filasFiltradas), [filasFiltradas]);
  const porLiquidar = useMemo(() => calcularPorLiquidar(filasFiltradas), [filasFiltradas]);
  const porMercado = useMemo(() => agruparPorDimension(filasFiltradas, "market"), [filasFiltradas]);
  const participacionTipo = useMemo(() => calcularParticipacion(filasFiltradas, "type"), [filasFiltradas]);
  const evolucionPrecioSemanal = useMemo(() => calcularEvolucionPrecioSemanal(filasFiltradas), [filasFiltradas]);

  // Premium vs Convencional PROYECTADO acumulado a cierre de año (pedido
  // explícito) — mismo cálculo que "Kg por Semana Según Etiqueta" de
  // Resumen de Exportaciones/Embarques (semanas reales + proyección de
  // cierre), solo que acá se arma como Participacion[] para reusar
  // PremiumConvencionalCard tal cual.
  const kgPorSemanaTipoBase = useMemo(() => calcularKgPorSemanaYCampo(filasFiltradas, "type"), [filasFiltradas]);
  const kgPorSemanaTipo = useMemo(
    () => aplicarProyeccionCierre(kgPorSemanaTipoBase.puntos, kgPorSemanaTipoBase.series),
    [kgPorSemanaTipoBase]
  );
  const cierreProyectado = useMemo(() => calcularCierreProyectado(kgPorSemanaTipo), [kgPorSemanaTipo]);
  const participacionTipoProyectado = useMemo((): Participacion[] => {
    if (!cierreProyectado) return [];
    let premiumKg = 0;
    let convencionalKg = 0;
    for (const p of kgPorSemanaTipo) {
      premiumKg += Number(p.PREMIUM ?? 0);
      convencionalKg += Number(p.CONVENCIONAL ?? 0);
    }
    return [
      { etiqueta: "PREMIUM", netWeight: premiumKg, participacionPct: cierreProyectado.premiumPct, puCif: null },
      { etiqueta: "CONVENCIONAL", netWeight: convencionalKg, participacionPct: cierreProyectado.convencionalPct, puCif: null },
    ];
  }, [cierreProyectado, kgPorSemanaTipo]);

  if (filas.length === 0) {
    return <p className="text-sm text-muted-foreground">Todavía no hay datos importados en Resumen de Exportaciones.</p>;
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 pt-6">
          <div className="space-y-2">
            <Label>Mercado</Label>
            <Select value={mercado || TODOS} onValueChange={(v) => setMercado(v === TODOS ? "" : v)}>
              <SelectTrigger className="w-48">
                <SelectValue placeholder="Mercado" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={TODOS}>Todos</SelectItem>
                {mercados.map((m) => (
                  <SelectItem key={m} value={m}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[1.15fr_1.15fr_1fr_1fr]">
        <KpiCards kpis={kpis} />
        <div className="lg:col-span-2">
          <PorLiquidarCard datos={porLiquidar} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <EvolucionPreciosSimpleChart puntos={evolucionPrecioSemanal} />
        <DimensionBreakdownChart titulo="Distribución por Mercado" filas={porMercado} colorPara={colorBadgeMercado} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <PremiumConvencionalCard titulo="Premium vs Convencional" datos={participacionTipo} variante="facturado" />
        <PremiumConvencionalCard
          titulo="Premium vs Convencional (Proyectado a cierre de año)"
          datos={participacionTipoProyectado}
          variante="facturado"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Button variant="outline" className="h-auto justify-between py-4" style={{ borderColor: PALETA_ARRIBADOS.titulo }} asChild>
          <Link href="/comex/embarques">
            <span className="flex items-center gap-2 text-left">
              <Ship className="h-5 w-5 shrink-0" style={{ color: PALETA_ARRIBADOS.titulo }} />
              <span>
                <span className="block font-semibold" style={{ color: PALETA_ARRIBADOS.titulo }}>
                  Ver Embarques
                </span>
                <span className="block text-xs text-muted-foreground">Detalle logístico y despachos</span>
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0" style={{ color: PALETA_ARRIBADOS.titulo }} />
          </Link>
        </Button>
        <Button variant="outline" className="h-auto justify-between py-4" style={{ borderColor: PALETA_LIQUIDADO.titulo }} asChild>
          <Link href="/comex/liquidaciones">
            <span className="flex items-center gap-2 text-left">
              <Receipt className="h-5 w-5 shrink-0" style={{ color: PALETA_LIQUIDADO.titulo }} />
              <span>
                <span className="block font-semibold" style={{ color: PALETA_LIQUIDADO.titulo }}>
                  Ver Liquidaciones
                </span>
                <span className="block text-xs text-muted-foreground">Resultados comerciales</span>
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0" style={{ color: PALETA_LIQUIDADO.titulo }} />
          </Link>
        </Button>
      </div>
    </div>
  );
}
