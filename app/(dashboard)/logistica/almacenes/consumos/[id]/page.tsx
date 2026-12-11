import Link from "next/link";
import { notFound } from "next/navigation";
import { FileDown, Pencil, PackageMinus } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EliminarMovimientoButton } from "@/components/shared/eliminar-movimiento-button";
import { BotonAnterior } from "@/components/shared/boton-anterior";
import { prisma } from "@/lib/db/prisma";
import { formatDate, formatDateTime, formatMoneda, formatCantidad } from "@/lib/utils";
import { eliminarConsumoAlmacenAction } from "@/lib/actions/consumo-almacen-actions";

export default async function ConsumoAlmacenDetallePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const consumo = await prisma.consumoAlmacen.findUnique({
    where: { id },
    include: { items: { include: { sku: true, almacenOrigen: true } }, sustentos: { orderBy: { numero: "asc" } } },
  });
  if (!consumo) notFound();

  const registrador = consumo.creadoPorId
    ? await prisma.usuario.findUnique({ where: { id: consumo.creadoPorId } })
    : null;

  const valorConsumido = consumo.items.reduce((acc, item) => acc + Number(item.valorConsumido), 0);
  // Casi siempre es uno solo; puede ser más de uno si el consumo repartió
  // un mismo producto entre varios almacenes al atender una Solicitud de
  // Despacho (ver "Ver Productos" en consumo-almacen-form.tsx).
  const almacenesUsados = [...new Map(consumo.items.map((item) => [item.almacenOrigen.id, item.almacenOrigen])).values()];

  return (
    <div className="space-y-6">
      <PageHeader
        titulo={`Consumo ${consumo.numero}`}
        descripcion={`${formatDateTime(consumo.fecha)}${consumo.horaRetiro ? ` ${consumo.horaRetiro}` : ""}`}
        acciones={
          <>
            <BotonAnterior />
            <Button variant="outline" asChild>
              <a href={`/api/pdf/consumo-almacen/${consumo.id}`} target="_blank" rel="noopener noreferrer">
                <FileDown className="mr-2 h-4 w-4" />
                Descargar PDF
              </a>
            </Button>
            <Button asChild>
              <Link
                href={
                  almacenesUsados.length === 1
                    ? `/logistica/almacenes/consumos/nuevo?almacenId=${almacenesUsados[0].id}`
                    : "/logistica/almacenes/consumos/nuevo"
                }
              >
                <PackageMinus className="mr-2 h-4 w-4" />
                Nuevo Consumo
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/logistica/almacenes/consumos/${consumo.id}/editar`}>
                <Pencil className="mr-2 h-4 w-4" />
                Editar
              </Link>
            </Button>
            <EliminarMovimientoButton
              id={consumo.id}
              numero={consumo.numero}
              etiqueta="el consumo"
              accion={eliminarConsumoAlmacenAction}
              redirectTo="/logistica/almacenes/consumos"
            />
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 rounded-lg border p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="text-muted-foreground">Tipo de movimiento</p>
          <p className="font-medium">Consumo</p>
        </div>
        <div>
          <p className="text-muted-foreground">Código del movimiento</p>
          <p className="font-medium">{consumo.numero}</p>
        </div>
        <div>
          <p className="text-muted-foreground">{almacenesUsados.length > 1 ? "Almacenes" : "Almacén"}</p>
          <p className="font-medium">
            {almacenesUsados.map((a, i) => (
              <span key={a.id}>
                {i > 0 && ", "}
                {a.nombre} <span className="font-mono text-muted-foreground">({a.codigo})</span>
              </span>
            ))}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground">Retirado por</p>
          <p className="font-medium">{consumo.retiradoPor ?? "—"}</p>
        </div>
        <div>
          <p className="text-muted-foreground">DNI de quien retira</p>
          <p className="font-medium">{consumo.retiradoPorDni ?? "—"}</p>
        </div>
        <div>
          <p className="text-muted-foreground">Registrado por</p>
          <p className="font-medium">{registrador ? `${registrador.nombres} ${registrador.apellidos}` : "—"}</p>
        </div>
        <div>
          <p className="text-muted-foreground">Hora de retiro</p>
          <p className="font-medium">{consumo.horaRetiro ?? "—"}</p>
        </div>
        <div>
          <p className="text-muted-foreground">Fecha de Contabilización</p>
          <p className="font-medium">{formatDate(consumo.fechaContabilizacion)}</p>
        </div>
        {consumo.vehiculoPlaca && (
          <div>
            <p className="text-muted-foreground">Placa del vehículo</p>
            <p className="font-medium">{consumo.vehiculoPlaca}</p>
          </div>
        )}
        {consumo.horometroKilometraje !== null && (
          <div>
            <p className="text-muted-foreground">Horómetro / Kilometraje</p>
            <p className="font-medium">{formatCantidad(Number(consumo.horometroKilometraje))}</p>
          </div>
        )}
        <div>
          <p className="text-muted-foreground">Evidencia de despacho</p>
          {consumo.fotoEvidenciaArchivo ? (
            <a
              href={`/api/almacenes/consumos/${consumo.id}/foto`}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium underline underline-offset-2"
            >
              Ver foto
            </a>
          ) : (
            <p className="font-medium">—</p>
          )}
        </div>
        {consumo.observaciones && (
          <div className="sm:col-span-2 lg:col-span-4">
            <p className="text-muted-foreground">Observaciones</p>
            <p className="font-medium">{consumo.observaciones}</p>
          </div>
        )}
        {consumo.firmaArchivo && (
          <div className="sm:col-span-2 lg:col-span-4">
            <p className="text-muted-foreground mb-1">Firma de quien retira</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/almacenes/consumos/${consumo.id}/firma`}
              alt="Firma de quien retira el material"
              className="h-24 w-auto rounded border bg-white"
            />
          </div>
        )}
        {consumo.sustentos.length > 0 && (
          <div className="sm:col-span-2 lg:col-span-4">
            <p className="text-muted-foreground mb-1">Sustentos</p>
            <ul className="space-y-1">
              {consumo.sustentos.map((s) => (
                <li key={s.id}>
                  <a
                    href={`/api/almacenes/consumos/sustento/${s.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium underline underline-offset-2"
                  >
                    {s.numero}. {s.nombreArchivo}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            {almacenesUsados.length > 1 && <TableHead>Almacén</TableHead>}
            <TableHead>Código</TableHead>
            <TableHead>Producto</TableHead>
            <TableHead>Lote</TableHead>
            <TableHead>F. producción</TableHead>
            <TableHead>F. vencimiento</TableHead>
            <TableHead className="text-right">Cantidad</TableHead>
            <TableHead>U.M.</TableHead>
            <TableHead className="text-right">Precio unit. ponderado (US$)</TableHead>
            <TableHead className="text-right">Valor consumido (US$)</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {consumo.items.map((item) => (
            <TableRow key={item.id}>
              {almacenesUsados.length > 1 && (
                <TableCell>
                  <span className="font-mono text-muted-foreground">{item.almacenOrigen.codigo}</span> {item.almacenOrigen.nombre}
                </TableCell>
              )}
              <TableCell className="font-medium">{item.sku.codigo}</TableCell>
              <TableCell>{item.sku.descripcion}</TableCell>
              <TableCell>{item.lote ?? "—"}</TableCell>
              <TableCell>{item.fechaProduccion ? formatDate(item.fechaProduccion) : "—"}</TableCell>
              <TableCell>{item.fechaVencimiento ? formatDate(item.fechaVencimiento) : "—"}</TableCell>
              <TableCell className="text-right">{Number(item.cantidad).toLocaleString("es-PE")}</TableCell>
              <TableCell>{item.unidadMedida}</TableCell>
              <TableCell className="text-right">{formatMoneda(Number(item.precioUnitarioPonderado), "USD")}</TableCell>
              <TableCell className="text-right">{formatMoneda(Number(item.valorConsumido), "USD")}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <div className="flex justify-end text-base">
        Total: <span className="ml-2 font-semibold text-primary">{formatMoneda(valorConsumido, "USD")}</span>
      </div>
    </div>
  );
}
