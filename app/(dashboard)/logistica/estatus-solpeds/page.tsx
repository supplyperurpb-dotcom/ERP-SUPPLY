import { PageHeader } from "@/components/shared/page-header";
import { PaginationControls, calcularPagina, REGISTROS_POR_PAGINA } from "@/components/shared/pagination-controls";
import { obtenerEstatusSolpeds, type FiltrosEstatusSolpeds } from "@/lib/estatus-solpeds";
import { FiltrosEstatusSolpedsBar } from "./filtros-estatus-solpeds";
import { TablaEstatusSolpeds } from "./tabla-estatus-solpeds";

export default async function EstatusSolpedsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;

  const filtros: FiltrosEstatusSolpeds = {
    fechaDesde: sp.fechaDesde,
    fechaHasta: sp.fechaHasta,
    numeroSolped: sp.numeroSolped,
    tipo: sp.tipo as FiltrosEstatusSolpeds["tipo"],
    producto: sp.producto,
    numeroOC: sp.numeroOC,
  };

  const { filas } = await obtenerEstatusSolpeds(filtros);

  const pagina = calcularPagina(sp.pagina);
  const totalPaginas = Math.max(1, Math.ceil(filas.length / REGISTROS_POR_PAGINA));
  const filasPagina = filas.slice((pagina - 1) * REGISTROS_POR_PAGINA, pagina * REGISTROS_POR_PAGINA);

  return (
    <div>
      <PageHeader
        titulo="Estatus Solpeds"
        descripcion="Seguimiento y trazabilidad de cada ítem de Solicitud de Pedido: aprobación, orden de compra/servicio, atención y valorización, en una sola tabla."
      />

      <FiltrosEstatusSolpedsBar valores={filtros} />

      <TablaEstatusSolpeds filas={filasPagina} />

      <PaginationControls paginaActual={pagina} totalPaginas={totalPaginas} total={filas.length} searchParams={sp} />
    </div>
  );
}
