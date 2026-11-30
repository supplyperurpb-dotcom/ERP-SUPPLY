"use client";

import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from "recharts";
import { SectionCard } from "@/components/ui/cards/section-card";
import { formatCantidad } from "@/lib/utils";
import { colorBadgeMercado } from "../liquidaciones/badge-colores";
import type { Participacion } from "@/lib/facturacion-exportacion";

const formatCompacto = new Intl.NumberFormat("es-PE", { notation: "compact", maximumFractionDigits: 2 });

// Dona de participación por mercado (sobre kg facturado) — mismos colores
// de Mercado que Liquidaciones/Embarques (ver badge-colores.ts), con el
// total en el centro. Datos ya calculados por calcularParticipacion en
// lib/facturacion-exportacion.ts.
export function DistribucionMercadoChart({ datos }: { datos: Participacion[] }) {
  const totalKg = datos.reduce((acc, d) => acc + d.netWeight, 0);

  return (
    <SectionCard title="Distribución por Mercado">
      {datos.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Sin datos para este filtro.</p>
      ) : (
        <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
          <div className="relative h-56">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={datos} dataKey="netWeight" nameKey="etiqueta" innerRadius="62%" outerRadius="90%" paddingAngle={2} stroke="none">
                  {datos.map((d) => (
                    <Cell key={d.etiqueta} fill={colorBadgeMercado(d.etiqueta)} />
                  ))}
                </Pie>
                <Tooltip formatter={(value, name) => [`${formatCantidad(Number(value))} kg`, String(name)]} />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-xl font-bold">{formatCompacto.format(totalKg)}</span>
              <span className="text-xs text-muted-foreground">kg</span>
            </div>
          </div>
          <ul className="space-y-2">
            {datos.map((d) => (
              <li key={d.etiqueta} className="flex items-center justify-between gap-2 text-sm">
                <span className="flex items-center gap-2">
                  <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: colorBadgeMercado(d.etiqueta) }} />
                  {d.etiqueta}
                </span>
                <span className="font-medium tabular-nums">{d.participacionPct.toFixed(1)}%</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </SectionCard>
  );
}
