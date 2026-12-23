import { notFound } from "next/navigation";
import Link from "next/link";
import { FileDown, Pencil } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BotonAnterior } from "@/components/shared/boton-anterior";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  ItemDecisionBotones,
  FinalizarAprobacionBoton,
  AnularSolicitudBoton,
  CerrarPosicionSolicitudBoton,
  ReabrirPosicionSolicitudBoton,
} from "../aprobar-rechazar-botones";
import { SeguimientoPedidoDialog, type ItemSeguimientoPedido, type GuiaRemisionSeguimiento } from "./seguimiento-pedido-dialog";
import type { ResumenOrden } from "@/components/shared/resumen-orden-dialog";
import { prisma } from "@/lib/db/prisma";
import { formatDate, formatDateTime, formatCantidad } from "@/lib/utils";
import { GERENCIAS_SOLPED, AREAS_SOLPED, TIPOS_NECESIDAD, CATEGORIAS_COMPRA, NOMBRE_SOLICITUD, type CategoriaCompraCodigo } from "@/lib/constants/compras";
import { getUsuarioActual } from "@/lib/auth/session";
import { esComprador, obtenerAprobadoresArea, puedeAprobarSolicitud } from "@/lib/compras";
import type { EstadoDocumento } from "@prisma/client";

const ESTADO_LABEL: Record<EstadoDocumento, string> = {
  BORRADOR: "Borrador",
  // Igual que en solicitudes-pedido-table.tsx: PENDIENTE se muestra como
  // "Borrador" tanto recién creada como al volver a editar una ya
  // aprobada (ver editarSolicitudPedidoAction).
  PENDIENTE: "Borrador",
  APROBADO: "Aprobada",
  RECHAZADO: "Rechazada",
  ANULADO: "Anulada",
};

const ESTADO_VARIANT: Record<EstadoDocumento, "success" | "destructive" | "secondary"> = {
  BORRADOR: "secondary",
  PENDIENTE: "secondary",
  APROBADO: "success",
  RECHAZADO: "destructive",
  ANULADO: "destructive",
};

const ESTADO_ITEM_LABEL: Record<string, string> = {
  PENDIENTE: "Pendiente",
  APROBADO: "Aprobado",
  RECHAZADO: "Rechazado",
};

const ESTADO_ITEM_VARIANT: Record<string, "success" | "destructive" | "secondary"> = {
  PENDIENTE: "secondary",
  APROBADO: "success",
  RECHAZADO: "destructive",
};

function formatUsd(n: number): string {
  return `US$ ${n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function nombreArea(valor: string) {
  return GERENCIAS_SOLPED.find((a) => a.valor === valor)?.nombre ?? valor;
}

function nombreAreaDetalle(valor: string) {
  return AREAS_SOLPED.find((a) => a.valor === valor)?.nombre ?? valor;
}

// Donde la Gerencia no se subdivide (ver AREAS_SOLPED), el Área lleva el
// mismo nombre que la Gerencia — no tiene sentido repetirlo dos veces.
function etiquetaAreaCompleta(area: string, areaDetalle: string) {
  const gerencia = nombreArea(area);
  const detalle = nombreAreaDetalle(areaDetalle);
  return detalle === gerencia ? gerencia : `${gerencia} — ${detalle}`;
}

export default async function SolicitudPedidoDetallePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const solicitud = await prisma.solicitudPedido.findUnique({
    where: { id },
    include: {
      items: {
        include: {
          sku: true,
          ordenCompraItems: {
            include: {
              ordenCompra: true,
              ingresosAlmacenItem: { include: { ingresoAlmacen: true } },
            },
          },
        },
      },
    },
  });

  if (!solicitud) notFound();

  const [usuario, aprobadores, aprobador, solicitante] = await Promise.all([
    getUsuarioActual(),
    obtenerAprobadoresArea(),
    solicitud.aprobadoPorId ? prisma.usuario.findUnique({ where: { id: solicitud.aprobadoPorId } }) : null,
    solicitud.solicitanteId ? prisma.usuario.findUnique({ where: { id: solicitud.solicitanteId } }) : null,
  ]);
  const aprobadoresPorArea = new Map(aprobadores.map((a) => [a.area, a.usuarioId]));
  const tienePermisoArea =
    !!usuario &&
    puedeAprobarSolicitud({ usuarioId: usuario.id, email: usuario.email, roles: usuario.roles, area: solicitud.area, aprobadoresPorArea });
  const puedeAprobar = solicitud.estado === "PENDIENTE" && tienePermisoArea;
  const todosDecididos = solicitud.items.every((item) => item.estado !== "PENDIENTE");
  // Anular es de quien tenga el rol ANULADOR, o un ADMIN como respaldo
  // (pedido explícito, 2026-12-03), sin importar el estado de la
  // solicitud — ver anularSolicitudPedidoAction.
  const puedeAnular =
    (usuario?.roles.includes("ANULADOR") || usuario?.roles.includes("ADMIN")) === true &&
    solicitud.estado !== "RECHAZADO" &&
    solicitud.estado !== "ANULADO";
  // Los Compradores son los únicos que pueden cerrar la posición de una
  // línea pendiente (ver esComprador en lib/compras.ts).
  const puedeCerrarPosicionesSolped = !!usuario && esComprador(usuario);
  // Editar: quien la creó, o Supply Chain/ADMIN (mismo criterio que
  // "areaEditable" al crear) — y solo si todavía no la jaló ninguna OC/OS
  // activa (si la única que la jaló está anulada/rechazada, se puede
  // volver a editar). Ver editarSolicitudPedidoAction.
  const fueJalada = solicitud.items.some((item) =>
    item.ordenCompraItems.some((oci) => oci.ordenCompra.estado !== "RECHAZADO" && oci.ordenCompra.estado !== "ANULADO")
  );
  const puedeEditar =
    !!usuario &&
    solicitud.estado !== "RECHAZADO" &&
    solicitud.estado !== "ANULADO" &&
    !fueJalada &&
    (usuario.roles.includes("ADMIN") || usuario.area === "SUPPLY_CHAIN" || solicitud.creadoPorId === usuario.id);
  // Para el seguimiento: por cada línea, cuánto ya se recibió en almacén (a
  // través de las OC activas que jalaron de ella) y con qué guía(s) de
  // remisión — una línea puede recibirse en más de un ingreso.
  const itemsSeguimiento: ItemSeguimientoPedido[] = solicitud.items.map((item) => {
    const ocsActivas = item.ordenCompraItems.filter(
      (oci) => oci.ordenCompra.estado !== "RECHAZADO" && oci.ordenCompra.estado !== "ANULADO"
    );
    const cantidadConOc = ocsActivas.reduce((acc, oci) => acc + Number(oci.cantidad), 0);
    const ingresos = ocsActivas.flatMap((oci) => oci.ingresosAlmacenItem);
    const cantidadRecibida = ingresos.reduce((acc, ing) => acc + Number(ing.cantidad), 0);
    const ingresosConGuia = new Map<string, GuiaRemisionSeguimiento>();
    for (const ing of ingresos) {
      const guiaRemision = ing.ingresoAlmacen.guiaRemision;
      if (!guiaRemision) continue;
      ingresosConGuia.set(ing.ingresoAlmacen.id, {
        ingresoId: ing.ingresoAlmacen.id,
        numero: guiaRemision,
        tieneArchivo: !!ing.ingresoAlmacen.guiaRemisionArchivo,
      });
    }
    const guiasRemision = [...ingresosConGuia.values()];
    const ordenes = ocsActivas.map((oci) => ({ id: oci.ordenCompra.id, numero: oci.ordenCompra.numero }));
    return {
      id: item.id,
      codigo: item.sku.codigo,
      descripcion: item.sku.descripcion,
      descripcionServicio: item.descripcion,
      unidadMedida: item.unidadMedida,
      cantidad: Number(item.cantidad),
      cantidadConOc,
      ordenes,
      guiasRemision,
      cantidadRecibida,
    };
  });

  // Para el "Ir a vista OC" del seguimiento sin salir de esta pantalla: un
  // resumen (con su propia lista completa de productos) de cada OC distinta
  // referenciada por algún item de esta solicitud.
  const ocIds = [...new Set(itemsSeguimiento.flatMap((i) => i.ordenes.map((o) => o.id)))];
  const ordenesReferenciadas =
    ocIds.length > 0
      ? await prisma.ordenCompra.findMany({
          where: { id: { in: ocIds } },
          include: { proveedor: true, items: { include: { sku: true } } },
        })
      : [];
  const resumenesOrdenes: Record<string, ResumenOrden> = {};
  for (const oc of ordenesReferenciadas) {
    resumenesOrdenes[oc.id] = {
      id: oc.id,
      numero: oc.numero,
      esServicio: oc.categoria === "SERVICIO",
      proveedor: oc.proveedor.razonSocial,
      fecha: formatDate(oc.fecha),
      estadoLabel: ESTADO_LABEL[oc.estado],
      moneda: oc.moneda,
      items: oc.items.map((item) => ({
        codigo: item.sku.codigo,
        descripcion: item.sku.descripcion,
        descripcionServicio: item.descripcion,
        unidadMedida: item.sku.unidadMedida,
        cantidad: Number(item.cantidad),
        subtotal: Number(item.subtotal),
      })),
    };
  }

  return (
    // Pedido explícito: toda la página sale en mayúscula (solo visual, vía
    // CSS -- no cambia el dato real ni lo que se envía al servidor).
    <div className="space-y-6 uppercase">
      <PageHeader
        titulo={`${NOMBRE_SOLICITUD[solicitud.categoria as CategoriaCompraCodigo]} ${solicitud.numero}`}
        descripcion={`${etiquetaAreaCompleta(solicitud.area, solicitud.areaDetalle)} · ${formatDate(solicitud.fecha)}`}
        acciones={
          <div className="flex gap-2">
            <BotonAnterior />
            {puedeEditar && (
              <Button variant="outline" asChild>
                <Link href={`/logistica/solicitudes-pedido/${solicitud.id}/editar`}>
                  <Pencil className="mr-2 h-4 w-4" />
                  Editar
                </Link>
              </Button>
            )}
            {puedeAprobar && (
              <FinalizarAprobacionBoton id={solicitud.id} numero={solicitud.numero} todosDecididos={todosDecididos} />
            )}
            {puedeAnular && (
              <AnularSolicitudBoton id={solicitud.id} numero={solicitud.numero} redirectTo="/logistica/solicitudes-pedido" />
            )}
            <Button variant="outline" asChild>
              <a href={`/api/pdf/solicitud-pedido/${solicitud.id}`} target="_blank" rel="noopener noreferrer">
                <FileDown className="mr-2 h-4 w-4" />
                Descargar PDF
              </a>
            </Button>
            <SeguimientoPedidoDialog
              numero={solicitud.numero}
              fecha={formatDate(solicitud.fecha)}
              responsable={solicitante ? `${solicitante.nombres} ${solicitante.apellidos}` : "—"}
              fechaCreacion={formatDateTime(solicitud.createdAt)}
              fechaAprobacion={solicitud.fechaAprobacion ? formatDateTime(solicitud.fechaAprobacion) : null}
              aprobadoPor={aprobador ? `${aprobador.nombres} ${aprobador.apellidos}` : null}
              esServicio={solicitud.categoria === "SERVICIO"}
              items={itemsSeguimiento}
              resumenesOrdenes={resumenesOrdenes}
            />
          </div>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Datos generales</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 text-sm">
          <div>
            <p className="text-muted-foreground">Estatus</p>
            <Badge variant={ESTADO_VARIANT[solicitud.estado]}>{ESTADO_LABEL[solicitud.estado]}</Badge>
          </div>
          <div>
            <p className="text-muted-foreground">Categoría</p>
            <p className="font-medium">
              {CATEGORIAS_COMPRA.find((c) => c.valor === solicitud.categoria)?.nombre ?? solicitud.categoria}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">Área</p>
            <p className="font-medium">{etiquetaAreaCompleta(solicitud.area, solicitud.areaDetalle)}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Fecha de pedido</p>
            <p className="font-medium">{formatDate(solicitud.fecha)}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Hora</p>
            <p className="font-medium">{solicitud.hora ?? "—"}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Fecha estimada de necesidad</p>
            <p className="font-medium">{formatDate(solicitud.fechaNecesidad)}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Tipo de necesidad</p>
            <p className="font-medium">
              {TIPOS_NECESIDAD.find((t) => t.valor === solicitud.tipoNecesidad)?.nombre ?? solicitud.tipoNecesidad}
            </p>
          </div>
          {aprobador && solicitud.fechaAprobacion && (
            <div>
              <p className="text-muted-foreground">
                {solicitud.estado === "RECHAZADO" ? "Rechazada por" : solicitud.estado === "ANULADO" ? "Anulada por" : "Aprobada por"}
              </p>
              <p className="font-medium">
                {aprobador.nombres} {aprobador.apellidos}
              </p>
              <p className="text-xs text-muted-foreground">{formatDateTime(solicitud.fechaAprobacion)}</p>
            </div>
          )}
          {solicitud.justificacion && (
            <div className="sm:col-span-2 lg:col-span-4">
              <p className="text-muted-foreground">Especificar Uso</p>
              <p className="font-medium">{solicitud.justificacion}</p>
            </div>
          )}
          {solicitud.comentarioRechazo && (
            <div className="sm:col-span-2 lg:col-span-4">
              <p className="text-muted-foreground">{solicitud.estado === "ANULADO" ? "Motivo de la anulación" : "Motivo del rechazo"}</p>
              <p className="font-medium">{solicitud.comentarioRechazo}</p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Productos</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Código</TableHead>
                  <TableHead>Producto</TableHead>
                  {solicitud.categoria === "SERVICIO" && <TableHead>Descripción del servicio</TableHead>}
                  <TableHead className="text-right">Solicitado</TableHead>
                  <TableHead className="text-right">Con OC</TableHead>
                  <TableHead className="text-right">Pendiente</TableHead>
                  <TableHead>Centro de costo</TableHead>
                  <TableHead>Campo</TableHead>
                  <TableHead className="text-right">Precio referencial</TableHead>
                  <TableHead className="text-right">Valorizado</TableHead>
                  <TableHead>Orden de Compra</TableHead>
                  <TableHead>Decisión</TableHead>
                  <TableHead>Posición</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {solicitud.items.map((item) => {
                  const cantidad = Number(item.cantidad);
                  const ocsActivas = item.ordenCompraItems.filter(
                    (oci) => oci.ordenCompra.estado !== "RECHAZADO" && oci.ordenCompra.estado !== "ANULADO"
                  );
                  const jalado = ocsActivas.reduce((acc, oci) => acc + Number(oci.cantidad), 0);
                  // Un ítem RECHAZADO o con la posición cerrada nunca queda
                  // pendiente de jalar, sin importar cuánto le falte (mismo
                  // criterio que cantidadPendiente en lib/compras.ts).
                  const pendiente =
                    item.estado === "RECHAZADO" || item.cerrado ? 0 : Math.round((cantidad - jalado) * 1000) / 1000;
                  return (
                    <TableRow key={item.id}>
                      <TableCell className="font-medium">{item.sku.codigo}</TableCell>
                      <TableCell>{item.sku.descripcion}</TableCell>
                      {solicitud.categoria === "SERVICIO" && (
                        <TableCell className="max-w-xs whitespace-pre-wrap">{item.descripcion || "—"}</TableCell>
                      )}
                      <TableCell className="text-right">
                        {formatCantidad(cantidad)} {item.unidadMedida}
                      </TableCell>
                      <TableCell className="text-right">
                        {formatCantidad(jalado)} {item.unidadMedida}
                      </TableCell>
                      <TableCell className="text-right font-medium">
                        {formatCantidad(pendiente)} {item.unidadMedida}
                      </TableCell>
                      <TableCell>{nombreArea(item.centroCosto)}</TableCell>
                      <TableCell>{item.campo || "—"}</TableCell>
                      <TableCell className="text-right">
                        {item.precioReferencial !== null ? (
                          formatUsd(Number(item.precioReferencial))
                        ) : (
                          <span className="text-muted-foreground">Sin precio referencial</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right font-medium">
                        {item.valorizadoReferencial !== null ? formatUsd(Number(item.valorizadoReferencial)) : "—"}
                      </TableCell>
                      <TableCell>
                        {ocsActivas.length === 0 ? (
                          <span className="text-muted-foreground">—</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {ocsActivas.map((oci) => (
                              <Link
                                key={oci.id}
                                href={`/logistica/ordenes-compra/${oci.ordenCompra.id}`}
                                className="underline underline-offset-2"
                              >
                                {oci.ordenCompra.numero}
                              </Link>
                            ))}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Badge variant={ESTADO_ITEM_VARIANT[item.estado]}>{ESTADO_ITEM_LABEL[item.estado]}</Badge>
                          {puedeAprobar && <ItemDecisionBotones itemId={item.id} />}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          {item.cerrado && <Badge variant="destructive">Cerrado</Badge>}
                          {puedeCerrarPosicionesSolped &&
                            item.estado !== "RECHAZADO" &&
                            (item.cerrado ? (
                              <ReabrirPosicionSolicitudBoton itemId={item.id} codigo={item.sku.codigo} />
                            ) : (
                              pendiente > 0 && <CerrarPosicionSolicitudBoton itemId={item.id} codigo={item.sku.codigo} />
                            ))}
                        </div>
                        {item.cerrado && item.motivoCierre && (
                          <p className="mt-1 text-xs text-muted-foreground">&quot;{item.motivoCierre}&quot;</p>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          {(() => {
            const conPrecio = solicitud.items.filter((item) => item.precioReferencial !== null);
            const sinPrecio = solicitud.items.length - conPrecio.length;
            const valorizadoTotal = conPrecio.reduce((acc, item) => acc + Number(item.valorizadoReferencial ?? 0), 0);
            return (
              <div className="mt-4 rounded-md border bg-muted/40 p-4 text-sm">
                <p className="mb-2 font-medium">Resumen de solicitud</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <p>
                    Productos solicitados: <span className="font-medium">{solicitud.items.length}</span>
                  </p>
                  <p>
                    Con precio referencial: <span className="font-medium">{conPrecio.length}</span>
                  </p>
                  <p>
                    Sin precio referencial: <span className="font-medium">{sinPrecio}</span>
                  </p>
                  <p>
                    Valorizado referencial: <span className="font-medium">{formatUsd(valorizadoTotal)}</span>
                  </p>
                </div>
                <p className="mt-3 text-xs font-semibold tracking-wide text-amber-700">
                  VALORIZACIÓN REFERENCIAL — NO REPRESENTA EL VALOR DE COMPRA
                </p>
              </div>
            );
          })()}
        </CardContent>
      </Card>
    </div>
  );
}
