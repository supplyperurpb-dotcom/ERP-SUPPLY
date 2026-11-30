import { SectionCard } from "@/components/ui/cards/section-card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatMoneda, formatCantidad } from "@/lib/utils";
import { DimensionBreakdownChart } from "../dashboard-exportaciones/dimension-breakdown-chart";
import { ValorBadge } from "../liquidaciones/valor-badge";
import type { FilaEmbarqueDimension } from "@/lib/comex/dashboard-embarques";

// Barra (izquierda) + tabla (derecha) de "Embarques por mercado"/"por
// etiqueta"/"por formato"/"por variedad" — reusa el mismo gráfico de
// barras horizontales de Resumen de Exportaciones (DimensionBreakdownChart);
// cuando se pasa colorPara, usa los mismos colores que Liquidaciones (ver
// badge-colores.ts). Pedido explícito: en vez de una columna de "Embarques"
// (conteo), la tabla muestra el PU ponderado (USD/kg) — liquidado si ya
// liquidó, facturado si no (ver calcularEmbarquePorDimension).
export function DimensionEmbarquesSection({
  titulo,
  nombreColumna,
  filas,
  colorPara,
}: {
  titulo: string;
  nombreColumna: string;
  filas: FilaEmbarqueDimension[];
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
          <p className="py-6 text-center text-sm text-muted-foreground">Sin datos para este filtro.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{nombreColumna}</TableHead>
                <TableHead numeric>Kg embarcados</TableHead>
                <TableHead numeric>PU ponderado</TableHead>
                <TableHead numeric>Valorizado (USD)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filas.map((f) => (
                <TableRow key={f.etiqueta}>
                  <TableCell>{colorPara ? <ValorBadge color={colorPara(f.etiqueta)}>{f.etiqueta}</ValorBadge> : f.etiqueta}</TableCell>
                  <TableCell numeric>{formatCantidad(f.kg)} kg</TableCell>
                  <TableCell numeric>{f.puPonderado !== null ? formatMoneda(f.puPonderado, "USD") : "—"}</TableCell>
                  <TableCell numeric>{formatMoneda(f.valor, "USD")}</TableCell>
                </TableRow>
              ))}
              <TableRow className="bg-muted/50 font-semibold">
                <TableCell>Total</TableCell>
                <TableCell numeric>{formatCantidad(totalKg)} kg</TableCell>
                <TableCell numeric>{totalKg > 0 ? formatMoneda(totalValor / totalKg, "USD") : "—"}</TableCell>
                <TableCell numeric>{formatMoneda(totalValor, "USD")}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        )}
      </SectionCard>
    </div>
  );
}
