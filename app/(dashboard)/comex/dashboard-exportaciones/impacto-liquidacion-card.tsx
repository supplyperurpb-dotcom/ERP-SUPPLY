import { TrendingDown, TrendingUp } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCantidad, formatMoneda } from "@/lib/utils";
import type { ResumenImpactoLiquidacion } from "@/lib/facturacion-exportacion";

const TODOS = "__todos__";

// Cuadro resumen aparte del gráfico de Evolución Semanal de Precios:
// cuánto se ganó o perdió, semana a semana, por liquidar a un precio
// distinto del facturado (diferencia de PU × Kg liquidados). Datos ya
// calculados por calcularImpactoLiquidacion (lib/facturacion-exportacion.ts).
//
// Filtro de Mercado propio de esta tarjeta (pedido explícito, 2026-12-29):
// además del filtro global de Mercado en FiltrosBar, acota solo esta
// tabla sin tocar el resto del dashboard — ver mercadoImpacto en
// DashboardExportacionesView.
export function ImpactoLiquidacionCard({
  resumen,
  mercados,
  mercado,
  onMercadoChange,
}: {
  resumen: ResumenImpactoLiquidacion;
  mercados: string[];
  mercado: string | null;
  onMercadoChange: (mercado: string | null) => void;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
        <CardTitle className="text-base">Impacto De Liquidación Vs. Facturado</CardTitle>
        <div className="flex items-center gap-2">
          <Label className="whitespace-nowrap text-sm text-muted-foreground">Mercado</Label>
          <Select value={mercado ?? TODOS} onValueChange={(v) => onMercadoChange(v === TODOS ? null : v)}>
            <SelectTrigger className="w-40">
              <SelectValue placeholder="Mercado" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={TODOS}>Todos</SelectItem>
              {mercados.map((m) => (
                <SelectItem key={m} value={m}>
                  {m}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {resumen.porSemana.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Todavía no hay semanas liquidadas para comparar.</p>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <p className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
                  <TrendingDown className="h-3.5 w-3.5 shrink-0 text-red-600" />
                  Pérdida Total
                </p>
                <p className="text-xl font-semibold text-red-600">– {formatMoneda(resumen.totalPerdida, "USD")}</p>
              </div>
              <div>
                <p className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
                  <TrendingUp className="h-3.5 w-3.5 shrink-0 text-green-600" />
                  Ganancia Total
                </p>
                <p className="text-xl font-semibold text-green-600">+ {formatMoneda(resumen.totalGanancia, "USD")}</p>
              </div>
              <div>
                <p className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
                  {resumen.neto >= 0 ? (
                    <TrendingUp className="h-3.5 w-3.5 shrink-0 text-green-600" />
                  ) : (
                    <TrendingDown className="h-3.5 w-3.5 shrink-0 text-red-600" />
                  )}
                  Neto
                </p>
                <p className={`text-xl font-semibold ${resumen.neto >= 0 ? "text-green-600" : "text-red-600"}`}>
                  {resumen.neto >= 0 ? "+" : ""}
                  {formatMoneda(resumen.neto, "USD")}
                </p>
              </div>
            </div>

            <Table>
              <TableHeader className="bg-muted/40">
                <TableRow>
                  <TableHead>Semana</TableHead>
                  <TableHead className="text-right">PU CIF Facturado</TableHead>
                  <TableHead className="text-right">PU CIF Liquidado</TableHead>
                  <TableHead className="text-right">Diferencia/Kg</TableHead>
                  <TableHead className="text-right">Kg Liquidados</TableHead>
                  <TableHead className="text-right">Impacto</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {resumen.porSemana.map((f) => (
                  <TableRow key={f.semana}>
                    <TableCell>W{f.semana}</TableCell>
                    <TableCell className="text-right">{formatMoneda(f.puFacturado, "USD")}</TableCell>
                    <TableCell className="text-right">{formatMoneda(f.puLiquidado, "USD")}</TableCell>
                    <TableCell className={`text-right ${f.diferenciaPorKg < 0 ? "text-red-600" : "text-green-600"}`}>
                      {f.diferenciaPorKg >= 0 ? "+" : ""}
                      {formatMoneda(f.diferenciaPorKg, "USD")}
                    </TableCell>
                    <TableCell className="text-right">{formatCantidad(f.kgLiquidado)} Kg</TableCell>
                    <TableCell className={`text-right font-medium ${f.impactoUsd < 0 ? "text-red-600" : "text-green-600"}`}>
                      {f.impactoUsd >= 0 ? "+" : ""}
                      {formatMoneda(f.impactoUsd, "USD")}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </>
        )}
      </CardContent>
    </Card>
  );
}
