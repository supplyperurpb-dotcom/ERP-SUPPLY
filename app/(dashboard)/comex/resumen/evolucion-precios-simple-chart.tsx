"use client";

import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { SectionCard } from "@/components/ui/cards/section-card";
import { formatMoneda } from "@/lib/utils";
import { PALETA_SOBRIA, COLOR_GRILLA, COLOR_EJE, ESTILO_LEYENDA } from "../dashboard-exportaciones/colores";
import type { PuntoEvolucionPrecio } from "@/lib/facturacion-exportacion";

const AZUL = PALETA_SOBRIA[1];
const GRIS = PALETA_SOBRIA[2];

const ETIQUETA_SERIE: Record<string, string> = {
  puFacturado: "PU CIF Facturado",
  puLiquidado: "PU CIF Liquidado",
};

// Pedido explícito: a diferencia de EvolucionPrecioChart (Resumen de
// Exportaciones/Liquidaciones), acá solo van las 2 líneas de precio, sin
// el desglose apilado de Kg Liquidado por categoría (PL/YL/TM/NF) — reusa
// el mismo cálculo (calcularEvolucionPrecioSemanal), solo pinta menos.
export function EvolucionPreciosSimpleChart({ puntos }: { puntos: PuntoEvolucionPrecio[] }) {
  return (
    <SectionCard title="Evolución semanal de precios" description="PU CIF Facturado vs PU CIF Liquidado">
      {puntos.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Sin datos para este filtro.</p>
      ) : (
        <div className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={puntos} margin={{ left: 8, right: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={COLOR_GRILLA} vertical={false} />
              <XAxis dataKey="semana" interval={0} fontSize={12} stroke={COLOR_EJE} tickLine={false} />
              <YAxis tickFormatter={(v) => formatMoneda(v, "USD")} fontSize={12} stroke={COLOR_EJE} tickLine={false} axisLine={false} />
              <Tooltip
                labelFormatter={(v) => `Semana ${v}`}
                formatter={(value, name) => [value === null ? "Sin datos esa semana" : formatMoneda(Number(value), "USD"), ETIQUETA_SERIE[String(name)] ?? String(name)]}
              />
              <Legend formatter={(v) => ETIQUETA_SERIE[v] ?? v} wrapperStyle={ESTILO_LEYENDA} />
              <Line type="monotone" dataKey="puFacturado" stroke={AZUL} strokeWidth={2} strokeDasharray="6 4" dot={false} connectNulls={false} />
              <Line type="monotone" dataKey="puLiquidado" stroke={GRIS} strokeWidth={2} dot={false} connectNulls={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </SectionCard>
  );
}
