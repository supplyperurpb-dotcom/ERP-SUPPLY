import { SectionCard } from "@/components/ui/cards/section-card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatMoneda, formatCantidad } from "@/lib/utils";
import { DimensionBreakdownChart } from "../dashboard-exportaciones/dimension-breakdown-chart";
import { ValorBadge } from "../liquidaciones/valor-badge";
import type { FilaDimension } from "@/lib/facturacion-exportacion";

function TablaDimension({
  nombreColumna,
  filas,
  colorPara,
}: {
  nombreColumna: string;
  filas: FilaDimension[];
  colorPara?: (etiqueta: string) => string;
}) {
  const totalKg = filas.reduce((acc, f) => acc + f.netWeight, 0);
  const totalValor = filas.reduce((acc, f) => acc + f.invoicedAmount, 0);
  const totalEmbarques = filas.reduce((acc, f) => acc + f.embarques, 0);

  if (filas.length === 0) {
    return <p className="py-6 text-center text-sm text-muted-foreground">Sin datos para este filtro.</p>;
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{nombreColumna}</TableHead>
          <TableHead numeric>Kg embarcados</TableHead>
          <TableHead numeric>Embarques</TableHead>
          <TableHead numeric>Facturado (USD)</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {filas.map((f) => (
          <TableRow key={f.etiqueta}>
            <TableCell>{colorPara ? <ValorBadge color={colorPara(f.etiqueta)}>{f.etiqueta}</ValorBadge> : f.etiqueta}</TableCell>
            <TableCell numeric>{formatCantidad(f.netWeight)} kg</TableCell>
            <TableCell numeric>{f.embarques}</TableCell>
            <TableCell numeric>{formatMoneda(f.invoicedAmount, "USD")}</TableCell>
          </TableRow>
        ))}
        <TableRow className="bg-muted/50 font-semibold">
          <TableCell>Total</TableCell>
          <TableCell numeric>{formatCantidad(totalKg)} kg</TableCell>
          <TableCell numeric>{totalEmbarques}</TableCell>
          <TableCell numeric>{formatMoneda(totalValor, "USD")}</TableCell>
        </TableRow>
      </TableBody>
    </Table>
  );
}

// Barra + tabla de "Embarques por mercado"/"por etiqueta"/"por formato" —
// reusa el mismo gráfico de barras horizontales de Resumen de
// Exportaciones (DimensionBreakdownChart); cuando se pasa colorPara, usa
// los mismos colores que Liquidaciones (ver badge-colores.ts) para que los
// 3 dashboards de COMEX se lean como un solo sistema — "Por formato" en
// Liquidaciones no pinta todos los formatos, así que acá tampoco pasa esa
// prop (queda en texto plano, igual criterio).
export function DimensionEmbarquesSection({
  titulo,
  nombreColumna,
  filas,
  colorPara,
  layout = "lado-a-lado",
}: {
  titulo: string;
  nombreColumna: string;
  filas: FilaDimension[];
  colorPara?: (etiqueta: string) => string;
  /** "lado-a-lado" (por defecto): gráfico y tabla en 2 tarjetas separadas,
   * una al lado de la otra. "apilado" (pedido explícito, Por formato): una
   * sola tarjeta, con la tabla debajo del gráfico. */
  layout?: "lado-a-lado" | "apilado";
}) {
  if (layout === "apilado") {
    return (
      <SectionCard title={titulo}>
        <div className="space-y-4">
          <DimensionBreakdownChart titulo={titulo} filas={filas} colorPara={colorPara} contenedor={false} />
          <TablaDimension nombreColumna={nombreColumna} filas={filas} colorPara={colorPara} />
        </div>
      </SectionCard>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <DimensionBreakdownChart titulo={titulo} filas={filas} colorPara={colorPara} />
      <SectionCard title={titulo}>
        <TablaDimension nombreColumna={nombreColumna} filas={filas} colorPara={colorPara} />
      </SectionCard>
    </div>
  );
}
