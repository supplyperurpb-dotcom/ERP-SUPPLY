"use client";

import { Wheat, PackageCheck, Package, TrendingUp } from "lucide-react";
import { Bar, ComposedChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { SectionCard } from "@/components/ui/cards/section-card";
import { KPICard } from "@/components/ui/cards/kpi-card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { COLOR_GRILLA, COLOR_EJE, ESTILO_LEYENDA } from "@/app/(dashboard)/comex/dashboard-exportaciones/colores";
import {
  COLOR_KG_HARVEST,
  COLOR_KG_BUDGET,
  COLOR_KG_OCT,
  PALETA_TOTAL_COSECHADO,
  PALETA_KG_APROVECHABLE,
  PALETA_KG_NACIONAL,
  PALETA_RENDIMIENTO,
} from "./colores";
import { RendimientoVariedadChart } from "./rendimiento-variedad-chart";
import { EvolucionNacionalChart } from "./evolucion-nacional-chart";

function formatNumero(n: number) {
  return n.toLocaleString("es-PE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

function formatPorcentaje(n: number) {
  return `${n.toLocaleString("es-PE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

type AcumuladoVariedad = { variedad: string; aprovechableKg: number; nacionalKg: number; totalKg: number };
type Rendimiento = { variedad: string; hectareas: number; kgEjec: number; kgProy: number };
type PresupuestoSemana = { semana: number; kgReal: number; kgBudget: number; kgOct: number; pctAvance: number };
type Kpis = { totalCosechado: number; kgAprovechable: number; kgNacional: number; rendimientoGlobal: number | null };

export function ReporteGeneralView({
  kpis,
  acumulado,
  rendimiento,
  hectareasTotal,
  presupuestoSemanal,
  ultimaSemanaConDato,
  evolucionNacional,
}: {
  kpis: Kpis;
  acumulado: AcumuladoVariedad[];
  rendimiento: Rendimiento[];
  hectareasTotal: number;
  presupuestoSemanal: PresupuestoSemana[];
  ultimaSemanaConDato: number;
  evolucionNacional: { semana: number; pct: number }[];
}) {
  const totalGeneral = acumulado.reduce((acc, f) => acc + f.totalKg, 0);

  const puntosGrafico = presupuestoSemanal.map((f) => ({
    categoria: `W${f.semana}`,
    "KG Harvest": f.kgReal,
    "KG Budget": f.kgBudget,
    "KG Oct": f.kgOct,
  }));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <KPICard
          label="Total cosechado"
          value={`${formatNumero(kpis.totalCosechado)} Kg`}
          paleta={PALETA_TOTAL_COSECHADO}
          icon={Wheat}
        />
        <KPICard
          label="Kg aprovechable"
          value={`${formatNumero(kpis.kgAprovechable)} Kg`}
          paleta={PALETA_KG_APROVECHABLE}
          icon={PackageCheck}
        />
        <KPICard label="Kg nacional" value={`${formatNumero(kpis.kgNacional)} Kg`} paleta={PALETA_KG_NACIONAL} icon={Package} />
        <KPICard
          label="Rendimiento"
          value={kpis.rendimientoGlobal !== null ? `${formatNumero(kpis.rendimientoGlobal)} Kg/Ha` : "—"}
          paleta={PALETA_RENDIMIENTO}
          icon={TrendingUp}
        />
      </div>

      <SectionCard
        title={ultimaSemanaConDato > 0 ? `Harvest Summary W${ultimaSemanaConDato}` : "Harvest Summary"}
        description="KG Harvest = ya cosechado. KG Budget / KG Oct desde /acopio/presupuesto."
      >
        {puntosGrafico.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Sin datos para esta campaña.</p>
        ) : (
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={puntosGrafico} margin={{ left: 8, right: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={COLOR_GRILLA} vertical={false} />
                <XAxis dataKey="categoria" interval={0} fontSize={13} stroke={COLOR_EJE} tickLine={false} />
                <YAxis
                  tickFormatter={(v) => formatNumero(Number(v))}
                  fontSize={13}
                  stroke={COLOR_EJE}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip formatter={(v) => formatNumero(Number(v))} />
                <Legend wrapperStyle={ESTILO_LEYENDA} />
                <Area type="monotone" dataKey="KG Budget" fill={COLOR_KG_BUDGET} stroke={COLOR_KG_BUDGET} fillOpacity={0.25} />
                <Area type="monotone" dataKey="KG Oct" fill={COLOR_KG_OCT} stroke={COLOR_KG_OCT} fillOpacity={0.45} />
                <Bar dataKey="KG Harvest" fill={COLOR_KG_HARVEST} maxBarSize={28} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </SectionCard>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SectionCard
          title="Rendimiento por variedad"
          description="Kg Proy. = lo ya cosechado + lo pendiente por cosechar (KG Oct). Hectáreas desde /acopio/presupuesto."
        >
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="bg-emerald-700 text-white">Variedad</TableHead>
                  <TableHead numeric className="bg-emerald-700 text-white">
                    # Ha
                  </TableHead>
                  <TableHead numeric className="bg-emerald-700 text-white">
                    Kg Proy.
                  </TableHead>
                  <TableHead numeric className="bg-emerald-700 text-white">
                    Kg Ejec.
                  </TableHead>
                  <TableHead numeric className="bg-emerald-700 text-white">
                    % Avance
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rendimiento.map((f) => (
                  <TableRow key={f.variedad}>
                    <TableCell className="font-medium">{f.variedad}</TableCell>
                    <TableCell numeric>{formatNumero(f.hectareas)}</TableCell>
                    <TableCell numeric>{formatNumero(f.kgProy)}</TableCell>
                    <TableCell numeric>{formatNumero(f.kgEjec)}</TableCell>
                    <TableCell numeric>{f.kgProy > 0 ? formatPorcentaje((f.kgEjec / f.kgProy) * 100) : "—"}</TableCell>
                  </TableRow>
                ))}
                <TableRow className="bg-emerald-50 font-semibold">
                  <TableCell>TOTAL</TableCell>
                  <TableCell numeric>{formatNumero(hectareasTotal)}</TableCell>
                  <TableCell numeric>{formatNumero(rendimiento.reduce((acc, f) => acc + f.kgProy, 0))}</TableCell>
                  <TableCell numeric>{formatNumero(rendimiento.reduce((acc, f) => acc + f.kgEjec, 0))}</TableCell>
                  <TableCell numeric>—</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </SectionCard>

        <SectionCard title="Acumulado por variedad" description="Suma de toda la temporada seleccionada.">
          {acumulado.every((f) => f.totalKg === 0) ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Sin datos para este año.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="bg-emerald-700 text-white">Variedad</TableHead>
                    <TableHead numeric className="bg-emerald-700 text-white">
                      Total Kg
                    </TableHead>
                    <TableHead numeric className="bg-emerald-700 text-white">
                      % Aprov.
                    </TableHead>
                    <TableHead numeric className="bg-emerald-700 text-white">
                      % Nacional
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {acumulado.map((f) => (
                    <TableRow key={f.variedad}>
                      <TableCell className="font-medium">{f.variedad}</TableCell>
                      <TableCell numeric className="font-semibold">
                        {formatNumero(f.totalKg)}
                      </TableCell>
                      <TableCell numeric>{f.totalKg > 0 ? formatPorcentaje((f.aprovechableKg / f.totalKg) * 100) : "—"}</TableCell>
                      <TableCell numeric>{f.totalKg > 0 ? formatPorcentaje((f.nacionalKg / f.totalKg) * 100) : "—"}</TableCell>
                    </TableRow>
                  ))}
                  <TableRow className="bg-emerald-50 font-semibold">
                    <TableCell>TOTAL</TableCell>
                    <TableCell numeric>{formatNumero(totalGeneral)}</TableCell>
                    <TableCell numeric>
                      {totalGeneral > 0
                        ? formatPorcentaje((acumulado.reduce((acc, f) => acc + f.aprovechableKg, 0) / totalGeneral) * 100)
                        : "—"}
                    </TableCell>
                    <TableCell numeric>
                      {totalGeneral > 0
                        ? formatPorcentaje((acumulado.reduce((acc, f) => acc + f.nacionalKg, 0) / totalGeneral) * 100)
                        : "—"}
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          )}
        </SectionCard>

        <RendimientoVariedadChart filas={rendimiento} />
      </div>

      <EvolucionNacionalChart datos={evolucionNacional} />
    </div>
  );
}
