"use client";

import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, LabelList, ResponsiveContainer } from "recharts";
import { SectionCard } from "@/components/ui/cards/section-card";
import { COLOR_GRILLA, COLOR_EJE } from "@/app/(dashboard)/comex/dashboard-exportaciones/colores";
import { COLOR_TURQUESA, COLOR_PISTA_BARRA } from "./colores";

function formatNumero(n: number) {
  return n.toLocaleString("es-PE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

// Barras horizontales turquesa sobre "pista" gris oscuro (pedido explícito,
// imagen de referencia): Kg/Ha Ejec. por variedad, mismo dato ya calculado
// en la tabla "Rendimiento por variedad" — el prop nativo `background` de
// recharts dibuja la pista detrás de cada barra, sin necesidad de apilar
// series.
export function RendimientoVariedadChart({ filas }: { filas: { variedad: string; hectareas: number; kgEjec: number }[] }) {
  const datos = filas.map((f) => ({ variedad: f.variedad, kgHaEjec: f.hectareas > 0 ? f.kgEjec / f.hectareas : 0 }));

  return (
    <SectionCard title="Rendimiento (Kg/Ha)" description="Kg Ejec. dividido entre hectáreas, por variedad.">
      {datos.every((d) => d.kgHaEjec === 0) ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Sin datos de hectáreas o cosecha.</p>
      ) : (
        <div style={{ height: Math.max(180, datos.length * 44 + 20) }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={datos} layout="vertical" margin={{ left: 8, right: 48 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={COLOR_GRILLA} horizontal={false} />
              <XAxis type="number" tick={false} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="variedad" width={80} fontSize={14} stroke={COLOR_EJE} tickLine={false} axisLine={false} />
              <Tooltip formatter={(v) => [`${formatNumero(Number(v))} Kg/Ha`, "Rendimiento"]} />
              <Bar
                dataKey="kgHaEjec"
                fill={COLOR_TURQUESA}
                radius={999}
                background={{ fill: COLOR_PISTA_BARRA, radius: 999 }}
                maxBarSize={28}
                isAnimationActive
                animationDuration={700}
                animationEasing="ease-out"
              >
                <LabelList dataKey="kgHaEjec" position="right" formatter={(v) => formatNumero(Number(v))} fontSize={13} fill={COLOR_EJE} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </SectionCard>
  );
}
