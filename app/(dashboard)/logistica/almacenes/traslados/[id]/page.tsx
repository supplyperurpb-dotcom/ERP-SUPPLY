import Link from "next/link";
import { notFound } from "next/navigation";
import { FileDown, Pencil } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EliminarMovimientoButton } from "@/components/shared/eliminar-movimiento-button";
import { BotonAnterior } from "@/components/shared/boton-anterior";
import { prisma } from "@/lib/db/prisma";
import { formatDate, formatDateTime, formatMoneda } from "@/lib/utils";
import { eliminarTrasladoAlmacenAction } from "@/lib/actions/traslado-almacen-actions";

export default async function TrasladoAlmacenDetallePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const traslado = await prisma.trasladoAlmacen.findUnique({
    where: { id },
    include: { almacenOrigen: true, almacenDestino: true, items: { include: { sku: true } } },
  });
  if (!traslado) notFound();

  const valorTotal = traslado.items.reduce((acc, item) => acc + Number(item.valorTotal), 0);

  return (
    <div className="space-y-6">
      <PageHeader
        titulo={`Traslado ${traslado.numero}`}
        descripcion={`${traslado.almacenOrigen.nombre} → ${traslado.almacenDestino.nombre} · ${formatDateTime(
          traslado.fecha
        )}`}
        acciones={
          <>
            <BotonAnterior />
            <Button variant="outline" asChild>
              <a href={`/api/pdf/traslado-almacen/${traslado.id}`} target="_blank" rel="noopener noreferrer">
                <FileDown className="mr-2 h-4 w-4" />
                Descargar acta
              </a>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/logistica/almacenes/traslados/${traslado.id}/editar`}>
                <Pencil className="mr-2 h-4 w-4" />
                Editar
              </Link>
            </Button>
            <EliminarMovimientoButton
              id={traslado.id}
              numero={traslado.numero}
              etiqueta="el traslado"
              accion={eliminarTrasladoAlmacenAction}
              redirectTo="/logistica/almacenes/traslados"
            />
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 rounded-lg border p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="text-muted-foreground">Tipo de movimiento</p>
          <p className="font-medium">Traslado</p>
        </div>
        <div>
          <p className="text-muted-foreground">Código del movimiento</p>
          <p className="font-medium">{traslado.numero}</p>
        </div>
        <div>
          <p className="text-muted-foreground">Almacén de origen</p>
          <p className="font-medium">
            {traslado.almacenOrigen.nombre}{" "}
            <span className="font-mono text-muted-foreground">({traslado.almacenOrigen.codigo})</span>
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">Almacén de destino</p>
          <p className="font-medium">
            {traslado.almacenDestino.nombre}{" "}
            <span className="font-mono text-muted-foreground">({traslado.almacenDestino.codigo})</span>
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">Fecha</p>
          <p className="font-medium">{formatDate(traslado.fecha)}</p>
        </div>
        <div>
          <p className="text-muted-foreground">Hora</p>
          <p className="font-medium">{traslado.hora ?? "—"}</p>
        </div>
        <div>
          <p className="text-muted-foreground">Guía de remisión</p>
          <p className="font-medium">{traslado.guiaRemision ?? "—"}</p>
        </div>
        <div>
          <p className="text-muted-foreground">RUC del remitente</p>
          <p className="font-medium">{traslado.remitenteRuc ?? "—"}</p>
        </div>
        <div>
          <p className="text-muted-foreground">Nombre del remitente</p>
          <p className="font-medium">{traslado.remitente ?? "—"}</p>
        </div>
        <div className="sm:col-span-2 lg:col-span-4">
          <p className="text-muted-foreground">Observaciones</p>
          <p className="font-medium">{traslado.observaciones ?? "—"}</p>
        </div>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Código</TableHead>
            <TableHead>Producto</TableHead>
            <TableHead>Lote</TableHead>
            <TableHead>F. producción</TableHead>
            <TableHead>F. vencimiento</TableHead>
            <TableHead className="text-right">Cantidad</TableHead>
            <TableHead>U.M.</TableHead>
            <TableHead className="text-right">Costo unit. ponderado (US$)</TableHead>
            <TableHead className="text-right">Valor (US$)</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {traslado.items.map((item) => (
            <TableRow key={item.id}>
              <TableCell className="font-medium">{item.sku.codigo}</TableCell>
              <TableCell>{item.sku.descripcion}</TableCell>
              <TableCell>{item.lote ?? "—"}</TableCell>
              <TableCell>{item.fechaProduccion ? formatDate(item.fechaProduccion) : "—"}</TableCell>
              <TableCell>{item.fechaVencimiento ? formatDate(item.fechaVencimiento) : "—"}</TableCell>
              <TableCell className="text-right">{Number(item.cantidad).toLocaleString("es-PE")}</TableCell>
              <TableCell>{item.unidadMedida}</TableCell>
              <TableCell className="text-right">{formatMoneda(Number(item.costoUnitario), "USD")}</TableCell>
              <TableCell className="text-right">{formatMoneda(Number(item.valorTotal), "USD")}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <div className="flex flex-col items-end gap-1 text-sm">
        <p className="text-base">
          Valor trasladado: <span className="font-semibold text-primary">{formatMoneda(valorTotal, "USD")}</span>
        </p>
      </div>
    </div>
  );
}
