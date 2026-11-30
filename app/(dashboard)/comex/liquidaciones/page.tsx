import { PageHeader } from "@/components/shared/page-header";
import { prisma } from "@/lib/db/prisma";
import { ComexNavButtons } from "../comex-nav-buttons";
import { LiquidacionesView } from "./liquidaciones-view";

export default async function LiquidacionesPage() {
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
        titulo="Dashboard de Liquidaciones"
        descripcion="Exportaciones · solo líneas ya liquidadas"
        acciones={<ComexNavButtons />}
      />
      <LiquidacionesView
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
