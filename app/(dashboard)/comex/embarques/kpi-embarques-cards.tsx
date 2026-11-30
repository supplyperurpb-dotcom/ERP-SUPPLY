import { Package, Container, Plane, Anchor, Truck } from "lucide-react";
import { KPICard } from "@/components/ui/cards/kpi-card";
import { formatCantidad, formatMoneda } from "@/lib/utils";
import { PALETA_FACTURADO, PALETA_ARRIBADOS, PALETA_EN_TRANSITO } from "../dashboard-exportaciones/colores";
import type { KpisEmbarques } from "@/lib/comex/dashboard-embarques";

// Pedido explícito, 2026-11-30: toda valorización acá es ponderada (ver
// valorPonderado en lib/facturacion-exportacion.ts) — liquidado si ya
// liquidó, facturado si todavía no. "# Embarques Marítimos"/"Aéreos"
// quedan como conteo puro (no tiene sentido valorizar un conteo de PO).
// Pedido explícito, 2026-12-01: Kg Arribados/En Tránsito van a la derecha
// de Kg embarcados (fila de arriba); Marítimos/Aéreos quedan abajo.
export function KpiEmbarquesCards({ kpis }: { kpis: KpisEmbarques }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <KPICard
        label="Kg embarcados"
        value={`${formatCantidad(kpis.kgEmbarcado)} Kg`}
        secondaryLine={formatMoneda(kpis.valorEmbarcado, "USD")}
        paleta={PALETA_FACTURADO}
        icon={Package}
      />
      <KPICard
        label="Embarques Arribados"
        value={`${formatCantidad(kpis.arribadoKg)} Kg`}
        secondaryLine={formatMoneda(kpis.arribadoValor, "USD")}
        paleta={PALETA_ARRIBADOS}
        icon={Anchor}
      />
      <KPICard
        label="Embarques en Tránsito"
        value={`${formatCantidad(kpis.enTransitoKg)} Kg`}
        secondaryLine={formatMoneda(kpis.enTransitoValor, "USD")}
        paleta={PALETA_EN_TRANSITO}
        icon={Truck}
      />
      <KPICard label="# Embarques Marítimos" value={String(kpis.embarquesMaritimos)} paleta={PALETA_FACTURADO} icon={Container} />
      <KPICard label="# Embarques Aéreos" value={String(kpis.embarquesAereos)} paleta={PALETA_FACTURADO} icon={Plane} />
    </div>
  );
}
