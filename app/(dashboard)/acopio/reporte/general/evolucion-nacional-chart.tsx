"use client";

import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { SectionCard } from "@/components/ui/cards/section-card";
import { COLOR_GRILLA, COLOR_EJE } from "@/app/(dashboard)/comex/dashboard-exportaciones/colores";
import { COLOR_EVOLUCION_NACIONAL } from "./colores";

function formatPorcentaje(n: number) {
  return `${n.toLocaleString("es-PE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

// % Nacional sobre el total cosechado, acumulado semana a semana (todas
// las variedades juntas) — ver cálculo en page.tsx. Etiqueta de % en cada
// punto, pedido explícito de la imagen de referencia.
export function EvolucionNacionalChart({ datos }: { datos: { semana: number; pct: number }[] }) {
  const puntos = datos.map((d) => ({ categoria: `W${d.semana}`, pct: d.pct }));

  return (
    <SectionCard title="Evolución % Nacional Acumulado" description="% de Kg Nacional sobre el total cosechado, acumulado semana a semana.">
      {puntos.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Sin datos para esta campaña.</p>
      ) : (
        <div className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={puntos} margin={{ top: 24, left: 8, right: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={COLOR_GRILLA} vertical={false} />
              <XAxis dataKey="categoria" interval={0} fontSize={13} stroke={COLOR_EJE} tickLine={false} />
              <YAxis
                tickFormatter={(v) => formatPorcentaje(Number(v))}
                fontSize={13}
                stroke={COLOR_EJE}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip formatter={(v) => formatPorcentaje(Number(v))} />
              <Line
                type="monotone"
                dataKey="pct"
                stroke={COLOR_EVOLUCION_NACIONAL}
                strokeWidth={2}
                dot={{ fill: COLOR_EVOLUCION_NACIONAL, r: 4 }}
                label={{
                  position: "top",
                  fontSize: 12,
                  fill: COLOR_EVOLUCION_NACIONAL,
                  formatter: (v: unknown) => formatPorcentaje(Number(v)),
                }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </SectionCard>
  );
}
