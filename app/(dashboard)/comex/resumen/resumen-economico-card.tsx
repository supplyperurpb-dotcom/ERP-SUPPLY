import { DollarSign, CheckCircle2, TrendingUp, Wallet } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMoneda } from "@/lib/utils";
import { PALETA_FACTURADO, PALETA_LIQUIDADO, PALETA_PENDIENTE } from "../dashboard-exportaciones/colores";
import type { ResumenEconomico } from "@/lib/comex/dashboard-resumen";

function FilaResumen({ icono: Icono, label, valor, color, destacar }: { icono: typeof DollarSign; label: string; valor: string; color: string; destacar?: boolean }) {
  return (
    <div className={destacar ? "flex items-center justify-between rounded-md bg-muted/50 px-2 py-1.5" : "flex items-center justify-between px-2 py-1"}>
      <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <Icono className="h-3.5 w-3.5 shrink-0" style={{ color }} />
        {label}
      </span>
      <span className="text-sm font-semibold tabular-nums" style={{ color: destacar ? color : undefined }}>
        {valor}
      </span>
    </div>
  );
}

// Ver calcularResumenEconomico en lib/comex/dashboard-resumen.ts — "Saldo
// por Liquidar" acá es simplemente valor facturado - valor liquidado
// (global), distinto del "Saldo por liquidar" de Liquidaciones.
export function ResumenEconomicoCard({ datos }: { datos: ResumenEconomico }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold">Resumen Económico</CardTitle>
      </CardHeader>
      <CardContent className="space-y-1">
        <FilaResumen icono={DollarSign} label="Valor Facturado" valor={formatMoneda(datos.valorFacturado, "USD")} color={PALETA_FACTURADO.titulo} />
        <FilaResumen icono={CheckCircle2} label="Valor Liquidado" valor={formatMoneda(datos.valorLiquidado, "USD")} color={PALETA_LIQUIDADO.titulo} />
        <FilaResumen icono={TrendingUp} label="PU CIF Facturado" valor={`${formatMoneda(datos.puCifFacturado, "USD")}/kg`} color={PALETA_FACTURADO.titulo} />
        <FilaResumen icono={TrendingUp} label="PU CIF Liquidado" valor={`${formatMoneda(datos.puCifLiquidado, "USD")}/kg`} color={PALETA_LIQUIDADO.titulo} />
        <FilaResumen
          icono={Wallet}
          label="Saldo por Liquidar"
          valor={formatMoneda(datos.saldoPorLiquidarValor, "USD")}
          color={PALETA_PENDIENTE.titulo}
          destacar
        />
      </CardContent>
    </Card>
  );
}
