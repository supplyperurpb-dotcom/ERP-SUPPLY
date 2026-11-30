import Link from "next/link";
import { Receipt, Ship, LayoutDashboard } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { prisma } from "@/lib/db/prisma";
import { DashboardExportacionesView } from "./dashboard-exportaciones-view";

export default async function DashboardExportacionesPage() {
  const filas = await prisma.facturacionExportacion.findMany({
    select: {
      dispatchDate: true,
      dispWeek: true,
      customer: true,
      market: true,
      originPort: true,
      destinationCountry: true,
      format: true,
      po: true,
      transportMode: true,
      weekEta: true,
      weekAta: true,
      statusEmbarque: true,
      settlementStatus: true,
      variety: true,
      type: true,
      label: true,
      destino: true,
      totalFob: true,
      invoicedAmount: true,
      cifLiquidatedTariffs: true,
      netWeight: true,
      netKilosLiquidated: true,
    },
    orderBy: { dispatchDate: "asc" },
  });

  return (
    <div>
      <PageHeader
        titulo="Resumen de Exportaciones"
        acciones={
          <>
            <Button variant="outline" asChild>
              <Link href="/comex/resumen">
                <LayoutDashboard className="mr-2 h-4 w-4" />
                Resumen
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/comex/embarques">
                <Ship className="mr-2 h-4 w-4" />
                Embarques
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/comex/liquidaciones">
                <Receipt className="mr-2 h-4 w-4" />
                Liquidaciones
              </Link>
            </Button>
          </>
        }
      />
      <DashboardExportacionesView
        filas={filas.map((f) => ({
          dispatchDate: f.dispatchDate,
          dispWeek: f.dispWeek,
          customer: f.customer,
          market: f.market,
          originPort: f.originPort,
          destinationCountry: f.destinationCountry,
          format: f.format,
          po: f.po,
          transportMode: f.transportMode,
          weekEta: f.weekEta,
          weekAta: f.weekAta,
          statusEmbarque: f.statusEmbarque,
          settlementStatus: f.settlementStatus,
          variety: f.variety,
          type: f.type,
          label: f.label,
          destino: f.destino,
          totalFob: Number(f.totalFob),
          invoicedAmount: Number(f.invoicedAmount),
          cifLiquidatedTariffs: Number(f.cifLiquidatedTariffs),
          netWeight: Number(f.netWeight),
          netKilosLiquidated: Number(f.netKilosLiquidated),
        }))}
      />
    </div>
  );
}
