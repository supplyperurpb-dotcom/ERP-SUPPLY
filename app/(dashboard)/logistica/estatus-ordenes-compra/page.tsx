import { PageHeader } from "@/components/shared/page-header";
import { PaginationControls, calcularPagina, REGISTROS_POR_PAGINA } from "@/components/shared/pagination-controls";
import { obtenerEstatusOrdenesCompra, type FiltrosEstatusOC } from "@/lib/estatus-ordenes-compra";
import { FiltrosEstatusOCBar } from "./filtros-estatus-oc";
import { TablaEstatusOC } from "./tabla-estatus-oc";

export default async function EstatusOrdenesCompraPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;

  const filtros: FiltrosEstatusOC = {
    fechaDesde: sp.fechaDesde,
    fechaHasta: sp.fechaHasta,
    tipo: sp.tipo as FiltrosEstatusOC["tipo"],
    busqueda: sp.busqueda,
  };

  const { filas } = await obtenerEstatusOrdenesCompra(filtros);

  const pagina = calcularPagina(sp.pagina);
  const totalPaginas = Math.max(1, Math.ceil(filas.length / REGISTROS_POR_PAGINA));
  const filasPagina = filas.slice((pagina - 1) * REGISTROS_POR_PAGINA, pagina * REGISTROS_POR_PAGINA);

  return (
    <div>
      <PageHeader
        titulo="Estatus Órdenes de Compra"
        descripcion="Seguimiento y trazabilidad de cada ítem de Orden de Compra/Servicio: origen, atención y valorización, en una sola tabla."
      />

      <FiltrosEstatusOCBar valores={filtros} />

      <TablaEstatusOC filas={filasPagina} />

      <PaginationControls paginaActual={pagina} totalPaginas={totalPaginas} total={filas.length} searchParams={sp} />
    </div>
  );
}
