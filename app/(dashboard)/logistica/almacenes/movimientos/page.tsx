import Link from "next/link";
import { Download } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { PaginationControls, REGISTROS_POR_PAGINA, calcularPagina } from "@/components/shared/pagination-controls";
import { BotonAnterior } from "@/components/shared/boton-anterior";
import { prisma } from "@/lib/db/prisma";
import { calcularMovimientosGlobal, type TipoMovimientoGlobal } from "@/lib/stock-almacen";
import { NuevoMovimientoDialog } from "../nuevo-movimiento-dialog";
import { FiltrosMovimientosBar } from "./filtros-movimientos";
import { MovimientosTable } from "./movimientos-table";

export default async function MovimientosAlmacenesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const filtros = {
    busqueda: sp.busqueda,
    almacenIds: sp.almacenIds ? sp.almacenIds.split(",") : undefined,
    tipo: sp.tipo as TipoMovimientoGlobal | undefined,
    desde: sp.desde,
    hasta: sp.hasta,
  };

  const [filas, almacenes] = await Promise.all([
    calcularMovimientosGlobal(filtros),
    prisma.almacen.findMany({ where: { activo: true }, orderBy: { codigo: "asc" } }),
  ]);

  const pagina = calcularPagina(sp.pagina);
  const totalPaginas = Math.max(1, Math.ceil(filas.length / REGISTROS_POR_PAGINA));
  const filasPagina = filas.slice((pagina - 1) * REGISTROS_POR_PAGINA, pagina * REGISTROS_POR_PAGINA);

  const paramsExcel = new URLSearchParams();
  if (sp.busqueda) paramsExcel.set("busqueda", sp.busqueda);
  if (sp.almacenIds) paramsExcel.set("almacenIds", sp.almacenIds);
  if (sp.tipo) paramsExcel.set("tipo", sp.tipo);
  if (sp.desde) paramsExcel.set("desde", sp.desde);
  if (sp.hasta) paramsExcel.set("hasta", sp.hasta);

  return (
    <div>
      <PageHeader
        titulo="Movimientos"
        descripcion="Ingresos, consumos, traslados y devoluciones de todos los almacenes."
        acciones={
          <>
            <BotonAnterior />
            <Button variant="outline" asChild>
              <Link href={`/api/excel/almacenes/movimientos-global${paramsExcel.toString() ? `?${paramsExcel.toString()}` : ""}`}>
                <Download className="mr-2 h-4 w-4" />
                Exportar a Excel
              </Link>
            </Button>
            <NuevoMovimientoDialog
              almacenes={almacenes.map((a) => ({
                id: a.id,
                codigo: a.codigo,
                nombre: a.nombre,
                categoriaGeneral: a.categoriaGeneral,
                esGeneral: a.esGeneral,
              }))}
            />
          </>
        }
      />

      <FiltrosMovimientosBar
        valores={{ ...filtros, almacenIds: sp.almacenIds }}
        almacenes={almacenes.map((a) => ({ id: a.id, codigo: a.codigo, nombre: a.nombre }))}
      />

      <MovimientosTable filas={filasPagina} />

      <PaginationControls paginaActual={pagina} totalPaginas={totalPaginas} total={filas.length} searchParams={sp} />
    </div>
  );
}
