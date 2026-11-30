import { SectionCard } from "@/components/ui/cards/section-card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatMoneda, formatCantidad } from "@/lib/utils";
import { DimensionBreakdownChart } from "../dashboard-exportaciones/dimension-breakdown-chart";
import { ValorBadge } from "../liquidaciones/valor-badge";
import { colorBadgeMercado } from "../liquidaciones/badge-colores";
import type { FilaDimension } from "@/lib/facturacion-exportacion";

// Barra + tabla de "Embarques por mercado" — reusa el mismo gráfico de
// barras horizontales de Resumen de Exportaciones (DimensionBreakdownChart)
// y los mismos colores de Mercado que Liquidaciones (ver badge-colores.ts),
// para que los 3 dashboards de COMEX se lean como un solo sistema.
export function MercadoEmbarquesSection({ filas }: { filas: FilaDimension[] }) {
  const totalKg = filas.reduce((acc, f) => acc + f.netWeight, 0);
  const totalValor = filas.reduce((acc, f) => acc + f.invoicedAmount, 0);
  const totalEmbarques = filas.reduce((acc, f) => acc + f.embarques, 0);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <DimensionBreakdownChart titulo="Embarques por mercado" filas={filas} colorPara={colorBadgeMercado} />
      <SectionCard title="Embarques por mercado">
        {filas.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Sin datos para este filtro.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Mercado</TableHead>
                <TableHead numeric>Kg embarcados</TableHead>
                <TableHead numeric>Embarques</TableHead>
                <TableHead numeric>Facturado (USD)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filas.map((f) => (
                <TableRow key={f.etiqueta}>
                  <TableCell>
                    <ValorBadge color={colorBadgeMercado(f.etiqueta)}>{f.etiqueta}</ValorBadge>
                  </TableCell>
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
        )}
      </SectionCard>
    </div>
  );
}
