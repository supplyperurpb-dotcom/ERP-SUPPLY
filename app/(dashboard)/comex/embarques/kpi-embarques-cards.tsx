import { Package, Container, Plane, Truck } from "lucide-react";
import { KPICard } from "@/components/ui/cards/kpi-card";
import { formatCantidad } from "@/lib/utils";
import { PALETA_FACTURADO, PALETA_EN_TRANSITO } from "../dashboard-exportaciones/colores";
import type { KpisEmbarques } from "@/lib/comex/dashboard-embarques";

export function KpiEmbarquesCards({ kpis }: { kpis: KpisEmbarques }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <KPICard label="Kg embarcados" value={`${formatCantidad(kpis.kgEmbarcado)} Kg`} paleta={PALETA_FACTURADO} icon={Package} />
      <KPICard label="Contenedores" value={String(kpis.contenedores)} paleta={PALETA_FACTURADO} icon={Container} />
      <KPICard label="Vuelos" value={String(kpis.vuelos)} paleta={PALETA_FACTURADO} icon={Plane} />
      <KPICard label="Embarques en tránsito" value={String(kpis.enTransito)} paleta={PALETA_EN_TRANSITO} icon={Truck} />
    </div>
  );
}
