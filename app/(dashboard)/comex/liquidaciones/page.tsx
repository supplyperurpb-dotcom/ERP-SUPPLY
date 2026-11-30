import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Receipt } from "lucide-react";

export default function LiquidacionesPage() {
  return (
    <div>
      <PageHeader titulo="Liquidaciones" />
      <EmptyState
        icono={Receipt}
        titulo="Dashboard en construcción"
        descripcion="Acá va a ir el nuevo dashboard de Liquidaciones."
      />
    </div>
  );
}
