"use client";

import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { SectionCard } from "@/components/ui/cards/section-card";
import { formatCantidad } from "@/lib/utils";
import { PALETA_SOBRIA, COLOR_GRILLA, COLOR_EJE } from "../dashboard-exportaciones/colores";
import type { PuntoEvolucionLiquidado } from "@/lib/comex/dashboard-liquidaciones";

const VERDE = PALETA_SOBRIA[4];

// Kg liquidado por semana de despacho — línea simple (a diferencia de
// EvolucionPrecioChart del Dashboard Exportaciones, acá no hay precio
// facturado/liquidado ni desglose por categoría, solo el total liquidado).
export function EvolucionLiquidacionChart({ puntos }: { puntos: PuntoEvolucionLiquidado[] }) {
  return (
    <SectionCard title="Evolución semanal de liquidaciones">
      {puntos.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Sin liquidaciones para este filtro.</p>
      ) : (
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={puntos} margin={{ left: 8, right: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={COLOR_GRILLA} vertical={false} />
              <XAxis dataKey="semana" tickFormatter={(v) => `S${v}`} fontSize={12} stroke={COLOR_EJE} tickLine={false} />
              <YAxis tickFormatter={(v) => formatCantidad(v)} fontSize={12} stroke={COLOR_EJE} tickLine={false} axisLine={false} />
              <Tooltip
                labelFormatter={(v) => `Semana ${v}`}
                formatter={(value) => [`${formatCantidad(Number(value))} Kg`, "Kg liquidado"]}
              />
              <Line
                type="monotone"
                dataKey="kgLiquidado"
                stroke={VERDE}
                strokeWidth={2}
                dot={{ r: 3, fill: VERDE }}
                activeDot={{ r: 5 }}
                isAnimationActive
                animationDuration={700}
                animationEasing="ease-out"
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </SectionCard>
  );
}
