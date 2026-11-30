"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Package, Anchor, CheckCircle2, Clock, Receipt, Ship, ChevronRight } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { KPICard } from "@/components/ui/cards/kpi-card";
import {
  filtrarFacturacion,
  agruparPorDimension,
  calcularParticipacion,
  calcularEvolucionPrecioSemanal,
  type FilaFacturacion,
} from "@/lib/facturacion-exportacion";
import { calcularResumenKg, calcularResumenEconomico } from "@/lib/comex/dashboard-resumen";
import { PALETA_FACTURADO, PALETA_LIQUIDADO, PALETA_PENDIENTE, PALETA_ARRIBADOS } from "../dashboard-exportaciones/colores";
import { DimensionBreakdownChart } from "../dashboard-exportaciones/dimension-breakdown-chart";
import { PremiumConvencionalCard } from "../dashboard-exportaciones/premium-convencional-card";
import { colorBadgeMercado } from "../liquidaciones/badge-colores";
import { formatCantidad, formatMoneda } from "@/lib/utils";
import { EvolucionPreciosSimpleChart } from "./evolucion-precios-simple-chart";
import { ResumenEconomicoCard } from "./resumen-economico-card";

const TODOS = "__todos__";

export function ResumenView({ filas }: { filas: FilaFacturacion[] }) {
  const mercados = useMemo(() => [...new Set(filas.map((f) => f.market))].sort(), [filas]);
  const [mercado, setMercado] = useState("");
  const filasFiltradas = useMemo(
    () => filtrarFacturacion(filas, { markets: mercado ? [mercado] : undefined }),
    [filas, mercado]
  );

  const resumenKg = useMemo(() => calcularResumenKg(filasFiltradas), [filasFiltradas]);
  const resumenEconomico = useMemo(() => calcularResumenEconomico(filasFiltradas), [filasFiltradas]);
  const porMercado = useMemo(() => agruparPorDimension(filasFiltradas, "market"), [filasFiltradas]);
  const participacionTipo = useMemo(() => calcularParticipacion(filasFiltradas, "type"), [filasFiltradas]);
  const evolucionPrecioSemanal = useMemo(() => calcularEvolucionPrecioSemanal(filasFiltradas), [filasFiltradas]);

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

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KPICard
          label="Kg Facturados"
          value={`${formatCantidad(resumenKg.facturadoKg)} Kg`}
          secondaryLine={formatMoneda(resumenKg.facturadoValor, "USD")}
          paleta={PALETA_FACTURADO}
          icon={Package}
        />
        <KPICard
          label="Kg Arribados"
          value={`${formatCantidad(resumenKg.arribadoKg)} Kg`}
          secondaryLine={formatMoneda(resumenKg.arribadoValor, "USD")}
          paleta={PALETA_ARRIBADOS}
          icon={Anchor}
        />
        <KPICard
          label="Kg Liquidados"
          value={`${formatCantidad(resumenKg.liquidadoKg)} Kg`}
          secondaryLine={formatMoneda(resumenKg.liquidadoValor, "USD")}
          paleta={PALETA_LIQUIDADO}
          icon={CheckCircle2}
        />
        <KPICard
          label="Kg por Liquidar"
          value={`${formatCantidad(resumenKg.pendienteKg)} Kg`}
          secondaryLine={formatMoneda(resumenKg.pendienteValor, "USD")}
          paleta={PALETA_PENDIENTE}
          icon={Clock}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <EvolucionPreciosSimpleChart puntos={evolucionPrecioSemanal} />
        <ResumenEconomicoCard datos={resumenEconomico} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <PremiumConvencionalCard titulo="Premium vs Convencional" datos={participacionTipo} variante="facturado" />
        <DimensionBreakdownChart titulo="Distribución por Mercado" filas={porMercado} colorPara={colorBadgeMercado} />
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
