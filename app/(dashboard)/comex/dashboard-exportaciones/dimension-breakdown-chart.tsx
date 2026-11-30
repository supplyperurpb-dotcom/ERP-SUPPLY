"use client";

import { BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip, LabelList, ResponsiveContainer } from "recharts";
import { SectionCard } from "@/components/ui/cards/section-card";
import { formatMoneda, formatCantidad } from "@/lib/utils";
import { PALETA_SOBRIA, COLOR_GRILLA, COLOR_EJE, GROSOR_MAX_BARRA } from "./colores";
import type { FilaDimension } from "@/lib/facturacion-exportacion";

// Barras horizontales de kg exportados por una dimensión (cliente, mercado,
// destino o formato) — genérico: no sabe qué dimensión está mostrando, solo
// recibe las filas ya agrupadas (ver agruparPorDimension en
// lib/facturacion-exportacion.ts) y el título a mostrar. El % de
// representación de cada barra se calcula acá mismo, sobre el total de
// las filas que le llegan (ya filtradas).
export function DimensionBreakdownChart({
  titulo,
  filas,
  mostrarEmbarques = true,
  colorPara,
  contenedor = true,
}: {
  titulo: string;
  filas: FilaDimension[];
  /** "Kg exportados por formato" no muestra embarques en el tooltip (una misma PO reparte varios formatos, así que ese conteo no es útil ahí). */
  mostrarEmbarques?: boolean;
  /** Si se pasa, cada barra y su etiqueta del eje Y toman este color en vez
   * del único azul de PALETA_SOBRIA (pedido explícito, Dashboard de
   * Liquidaciones: ver badge-colores.ts en esa carpeta) — el resto de usos
   * de este chart (Dashboard Exportaciones) no la pasa, así que no cambian. */
  colorPara?: (etiqueta: string) => string;
  /** false = sin su propia SectionCard (solo el gráfico) — para incrustarlo
   * dentro de otra tarjeta junto con, por ejemplo, una tabla debajo (ver
   * DimensionEmbarquesSection, layout "apilado"). Por defecto true: se
   * comporta igual que siempre. */
  contenedor?: boolean;
}) {
  const alto = Math.max(120, filas.length * 36 + 20);
  const totalKg = filas.reduce((acc, f) => acc + f.netWeight, 0);
  const datos = filas.map((f) => ({ ...f, participacionPct: totalKg > 0 ? (f.netWeight / totalKg) * 100 : 0 }));

  // Tick a medida del eje Y, solo cuando hay colorPara — reemplaza el tick
  // por defecto (texto gris único) por uno coloreado según la etiqueta.
  function tickColor({
    x,
    y,
    payload,
  }: {
    x?: string | number;
    y?: string | number;
    payload?: { value: string | number };
  }) {
    if (!colorPara || !payload) return <g />;
    const etiqueta = String(payload.value);
    return (
      <text x={Number(x)} y={Number(y)} dy={4} textAnchor="end" fontSize={16} fill={colorPara(etiqueta)} fontWeight={600}>
        {etiqueta}
      </text>
    );
  }

  const contenido =
    filas.length === 0 ? (
      <p className="py-6 text-center text-sm text-muted-foreground">Sin datos para este filtro.</p>
    ) : (
      <div style={{ height: alto }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={datos} layout="vertical" margin={{ left: 8, right: 48 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={COLOR_GRILLA} horizontal={false} />
            <XAxis type="number" tick={false} axisLine={false} tickLine={false} />
            <YAxis
              type="category"
              dataKey="etiqueta"
              width={140}
              fontSize={16}
              stroke={COLOR_EJE}
              tickLine={false}
              axisLine={false}
              tick={colorPara ? tickColor : undefined}
            />
            <Tooltip
              formatter={(value, name, item) => {
                const payload = item?.payload as (FilaDimension & { participacionPct: number }) | undefined;
                const pctTexto = payload ? ` (${payload.participacionPct.toFixed(1)}%)` : "";
                const embarquesTexto =
                  payload && mostrarEmbarques ? ` · ${payload.embarques} embarque${payload.embarques === 1 ? "" : "s"}` : "";
                return name === "netWeight"
                  ? [`${formatCantidad(Number(value))} Kg${pctTexto}${embarquesTexto}`, "Kg"]
                  : [formatMoneda(Number(value), "USD"), "Facturado"];
              }}
            />
            <Bar
              dataKey="netWeight"
              fill={PALETA_SOBRIA[0]}
              radius={999}
              maxBarSize={GROSOR_MAX_BARRA}
              activeBar={{ fillOpacity: 0.85 }}
              isAnimationActive
              animationDuration={700}
              animationEasing="ease-out"
            >
              {colorPara && datos.map((d) => <Cell key={d.etiqueta} fill={colorPara(d.etiqueta)} />)}
              <LabelList
                dataKey="participacionPct"
                position="right"
                formatter={(v) => (typeof v === "number" ? `${v.toFixed(1)}%` : "")}
                fontSize={16}
                fill={COLOR_EJE}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    );

  if (!contenedor) return contenido;

  return <SectionCard title={titulo}>{contenido}</SectionCard>;
}
