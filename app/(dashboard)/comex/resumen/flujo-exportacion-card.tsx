import { FileText, Anchor, CheckCircle2, ArrowRight, Truck, AlertTriangle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCantidad } from "@/lib/utils";
import { PALETA_FACTURADO, PALETA_ARRIBADOS, PALETA_LIQUIDADO, PALETA_EN_TRANSITO, PALETA_PENDIENTE } from "../dashboard-exportaciones/colores";
import type { FlujoExportacion } from "@/lib/comex/dashboard-resumen";

function PasoFlujo({
  icono: Icono,
  label,
  kg,
  subtexto,
  color,
}: {
  icono: typeof FileText;
  label: string;
  kg: number;
  subtexto: string;
  color: string;
}) {
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-1 rounded-lg border-t-4 bg-muted/30 px-3 py-3 text-center" style={{ borderTopColor: color }}>
      <Icono className="h-5 w-5 shrink-0" style={{ color }} />
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="truncate text-lg font-semibold tabular-nums" style={{ color }}>
        {formatCantidad(kg)} kg
      </p>
      <p className="truncate text-xs text-muted-foreground">{subtexto}</p>
    </div>
  );
}

// Resumen visual del flujo Facturado -> Arribado -> Liquidado (pedido
// explícito: sin el paso "Embarcado"), con una barra de progreso (%
// liquidado sobre facturado) y, al costado, cuánto está en tránsito y
// cuánto sigue pendiente de liquidar — datos ya calculados por
// calcularFlujoExportacion en lib/comex/dashboard-resumen.ts.
export function FlujoExportacionCard({ flujo }: { flujo: FlujoExportacion }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold">Flujo de Exportación</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center gap-2">
          <PasoFlujo
            icono={FileText}
            label="Facturado"
            kg={flujo.facturadoKg}
            subtexto={formatCantidad(flujo.facturadoValor)}
            color={PALETA_FACTURADO.titulo}
          />
          <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          <PasoFlujo
            icono={Anchor}
            label="Arribado"
            kg={flujo.arribadoKg}
            subtexto={`${flujo.arribadoEmbarques} embarques`}
            color={PALETA_ARRIBADOS.titulo}
          />
          <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          <PasoFlujo
            icono={CheckCircle2}
            label="Liquidado"
            kg={flujo.liquidadoKg}
            subtexto={formatCantidad(flujo.liquidadoValor)}
            color={PALETA_LIQUIDADO.titulo}
          />
        </div>

        <div className="flex flex-col items-center gap-3 sm:flex-row">
          <div className="h-3 w-full flex-1 overflow-hidden rounded-full bg-muted">
            <div
              className="flex h-full items-center justify-center rounded-full text-[10px] font-semibold text-white"
              style={{ width: `${Math.min(100, flujo.progresoPct).toFixed(1)}%`, backgroundColor: PALETA_LIQUIDADO.titulo }}
            >
              {flujo.progresoPct >= 12 ? `${flujo.progresoPct.toFixed(1)}%` : ""}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-3 text-xs">
            <span className="flex items-center gap-1.5 font-medium" style={{ color: PALETA_EN_TRANSITO.titulo }}>
              <Truck className="h-3.5 w-3.5 shrink-0" />
              En tránsito: {formatCantidad(flujo.enTransitoKg)} kg ({flujo.enTransitoPct.toFixed(1)}%)
            </span>
            <span className="flex items-center gap-1.5 font-medium" style={{ color: PALETA_PENDIENTE.titulo }}>
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              Pendiente de liquidar: {formatCantidad(flujo.pendienteKg)} kg ({flujo.pendientePct.toFixed(1)}%)
            </span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
