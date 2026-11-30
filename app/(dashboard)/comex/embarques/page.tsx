import Link from "next/link";
import { BarChart3, Ship } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";

export default function EmbarquesPage() {
  return (
    <div>
      <PageHeader
        titulo="Embarques"
        acciones={
          <Button variant="outline" asChild>
            <Link href="/comex/dashboard-exportaciones">
              <BarChart3 className="mr-2 h-4 w-4" />
              Resumen
            </Link>
          </Button>
        }
      />
      <EmptyState icono={Ship} titulo="Dashboard en construcción" descripcion="Acá va a ir el nuevo dashboard de Embarques." />
    </div>
  );
}
