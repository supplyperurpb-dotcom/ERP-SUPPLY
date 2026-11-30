import { SectionCard } from "@/components/ui/cards/section-card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatMoneda, formatCantidad } from "@/lib/utils";
import { DimensionBreakdownChart } from "../dashboard-exportaciones/dimension-breakdown-chart";
import { ValorBadge } from "./valor-badge";
import type { FilaLiquidacionDimension } from "@/lib/comex/dashboard-liquidaciones";

// Barra + tabla de "Liquidaciones por mercado"/"por etiqueta"/"por
// formato" — reusa el mismo gráfico de barras horizontales del Dashboard
// Exportaciones (DimensionBreakdownChart), mapeando kg/valor liquidado a
// sus mismos nombres de campo (netWeight/invoicedAmount) para no duplicar
// el chart.
export function LiquidacionDimensionSection({
  titulo,
  nombreColumna,
  filas,
  colorPara,
}: {
  titulo: string;
  nombreColumna: string;
  filas: FilaLiquidacionDimension[];
  /** Pinta la celda como recuadro de color (ver badge-colores.ts) — solo
   * Mercado y Etiqueta tienen colores asignados; "Por formato" no pasa
   * esta prop y queda como texto plano. */
  colorPara?: (etiqueta: string) => string;
}) {
  const totalKg = filas.reduce((acc, f) => acc + f.kg, 0);
  const totalValor = filas.reduce((acc, f) => acc + f.valor, 0);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <DimensionBreakdownChart
        titulo={titulo}
        filas={filas.map((f) => ({ etiqueta: f.etiqueta, netWeight: f.kg, invoicedAmount: f.valor, embarques: 0 }))}
        mostrarEmbarques={false}
        colorPara={colorPara}
      />
      <SectionCard title={titulo}>
        {filas.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Sin liquidaciones para este filtro.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{nombreColumna}</TableHead>
                <TableHead numeric>Kg liquidados</TableHead>
                <TableHead numeric>Valor neto (USD)</TableHead>
                <TableHead numeric>USD/kg</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filas.map((f) => (
                <TableRow key={f.etiqueta}>
                  <TableCell>{colorPara ? <ValorBadge color={colorPara(f.etiqueta)}>{f.etiqueta}</ValorBadge> : f.etiqueta}</TableCell>
                  <TableCell numeric>{formatCantidad(f.kg)} kg</TableCell>
                  <TableCell numeric>{formatMoneda(f.valor, "USD")}</TableCell>
                  <TableCell numeric>{f.puCif !== null ? formatMoneda(f.puCif, "USD") : "—"}</TableCell>
                </TableRow>
              ))}
              <TableRow className="bg-muted/50 font-semibold">
                <TableCell>Total</TableCell>
                <TableCell numeric>{formatCantidad(totalKg)} kg</TableCell>
                <TableCell numeric>{formatMoneda(totalValor, "USD")}</TableCell>
                <TableCell numeric>{totalKg > 0 ? formatMoneda(totalValor / totalKg, "USD") : "—"}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        )}
      </SectionCard>
    </div>
  );
}
