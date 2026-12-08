import Link from "next/link";
import { PackageMinus, Download, FileDown } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EliminarMovimientoButton } from "@/components/shared/eliminar-movimiento-button";
import { BotonAnterior } from "@/components/shared/boton-anterior";
import { prisma } from "@/lib/db/prisma";
import { formatDateTime } from "@/lib/utils";
import { eliminarConsumoAlmacenAction } from "@/lib/actions/consumo-almacen-actions";

export default async function ConsumosAlmacenPage() {
  const consumos = await prisma.consumoAlmacen.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { items: { include: { almacenOrigen: true } } },
  });

  return (
    <div>
      <PageHeader
        titulo="Consumos de almacén"
        descripcion="Salidas de materiales por consumo (no trasladados a otro almacén)."
        acciones={
          <>
            <BotonAnterior />
            <Button variant="outline" asChild>
              <Link href="/api/excel/almacenes/consumos">
                <Download className="mr-2 h-4 w-4" />
                Exportar a Excel
              </Link>
            </Button>
            <Button asChild>
              <Link href="/logistica/almacenes/consumos/nuevo">
                <PackageMinus className="mr-2 h-4 w-4" />
                Nuevo consumo
              </Link>
            </Button>
          </>
        }
      />

      {consumos.length === 0 ? (
        <EmptyState
          icono={PackageMinus}
          titulo="Aún no hay consumos registrados"
          descripcion="Registra el primer consumo con el botón 'Nuevo consumo' de arriba."
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Número</TableHead>
              <TableHead>Fecha</TableHead>
              <TableHead>Almacén</TableHead>
              <TableHead className="text-right">Ítems</TableHead>
              <TableHead className="text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {consumos.map((consumo) => {
              const nombresAlmacenes = [...new Set(consumo.items.map((item) => item.almacenOrigen.nombre))];
              return (
              <TableRow key={consumo.id}>
                <TableCell className="font-medium">{consumo.numero}</TableCell>
                <TableCell>{formatDateTime(consumo.fecha)}</TableCell>
                <TableCell>{nombresAlmacenes.join(", ")}</TableCell>
                <TableCell className="text-right">{consumo.items.length}</TableCell>
                <TableCell className="flex justify-end gap-1">
                  <Button variant="outline" size="sm" asChild title="Vista previa en PDF">
                    <a href={`/api/pdf/consumo-almacen/${consumo.id}`} target="_blank" rel="noopener noreferrer">
                      <FileDown className="h-4 w-4" />
                    </a>
                  </Button>
                  <Button variant="outline" size="sm" asChild>
                    <Link href={`/logistica/almacenes/consumos/${consumo.id}`}>Ver</Link>
                  </Button>
                  <EliminarMovimientoButton
                    id={consumo.id}
                    numero={consumo.numero}
                    etiqueta="el consumo"
                    accion={eliminarConsumoAlmacenAction}
                  />
                </TableCell>
              </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
