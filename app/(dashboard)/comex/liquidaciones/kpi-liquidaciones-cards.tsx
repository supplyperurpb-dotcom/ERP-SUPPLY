import { Package, Banknote, Tag, Wallet } from "lucide-react";
import { KPICard } from "@/components/ui/cards/kpi-card";
import { formatMoneda, formatCantidad } from "@/lib/utils";
import { PALETA_LIQUIDADO, PALETA_PENDIENTE } from "../dashboard-exportaciones/colores";
import type { KpisLiquidaciones } from "@/lib/comex/dashboard-liquidaciones";

// Mismos tonos semánticos que el Dashboard Exportaciones (PALETA_LIQUIDADO
// para lo ya liquidado, PALETA_PENDIENTE para lo pendiente) — ver
// colores.ts: "Liquidado" = verde, "Pendiente" = gris.
export function KpiLiquidacionesCards({ kpis }: { kpis: KpisLiquidaciones }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <KPICard label="Kg liquidados" value={`${formatCantidad(kpis.kgLiquidado)} Kg`} paleta={PALETA_LIQUIDADO} icon={Package} />
      <KPICard
        label="Valor neto liquidado"
        value={formatMoneda(kpis.valorLiquidado, "USD")}
        paleta={PALETA_LIQUIDADO}
        icon={Banknote}
      />
      <KPICard
        label="Precio promedio"
        value={`${formatMoneda(kpis.precioPromedio, "USD")}/kg`}
        paleta={PALETA_LIQUIDADO}
        icon={Tag}
      />
      <KPICard
        label="Saldo por liquidar"
        value={formatMoneda(kpis.saldoPorLiquidarUsd, "USD")}
        paleta={PALETA_PENDIENTE}
        icon={Wallet}
      />
    </div>
  );
}
