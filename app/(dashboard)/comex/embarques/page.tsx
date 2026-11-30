import Link from "next/link";
import { BarChart3, LayoutDashboard } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { prisma } from "@/lib/db/prisma";
import { extraerLogisticaEmbarque, type LogisticaEmbarque } from "@/lib/comex/dashboard-embarques";
import { EmbarquesView } from "./embarques-view";

export default async function EmbarquesPage() {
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

  // Naviera/Contenedor/BL/ETD/ETA/ATA no viven en facturacion_exportacion
  // (ver dashboard-embarques.ts) — se cruzan por PO contra HistoricalBilling,
  // que sí trae esas 130 columnas originales del Excel en datosOriginales.
  // Una PO puede repetirse varias veces ahí (una línea por variedad/
  // formato); basta la primera, esos campos son por embarque, no por línea.
  const posUnicas = [...new Set(filas.map((f) => f.po))];
  const historico = await prisma.historicalBilling.findMany({
    where: { po: { in: posUnicas } },
    select: { po: true, datosOriginales: true },
  });
  const logisticaPorPo: Record<string, LogisticaEmbarque> = {};
  for (const h of historico) {
    if (!(h.po in logisticaPorPo)) logisticaPorPo[h.po] = extraerLogisticaEmbarque(h.datosOriginales);
  }

  return (
    <div>
      <PageHeader
        titulo="Embarques"
        descripcion="Exportaciones · embarques por PO (marítimo/aéreo)"
        acciones={
          <>
            <Button variant="outline" asChild>
              <Link href="/comex/dashboard-exportaciones">
                <BarChart3 className="mr-2 h-4 w-4" />
                General
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/comex/resumen">
                <LayoutDashboard className="mr-2 h-4 w-4" />
                Resumen
              </Link>
            </Button>
          </>
        }
      />
      <EmbarquesView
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
        logisticaPorPo={logisticaPorPo}
      />
    </div>
  );
}
