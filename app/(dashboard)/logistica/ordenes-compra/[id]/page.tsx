import { notFound } from "next/navigation";
import Link from "next/link";
import { FileDown, Check, X as XIcon, Clock, Pencil } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  AnularOrdenBoton,
  FirmarOrdenBotones,
  AnularFirmaBoton,
  CerrarPosicionBoton,
  ReabrirPosicionBoton,
  EnviarAprobacionBoton,
  AnteriorBoton,
  SolicitarAnulacionBoton,
} from "../aprobar-rechazar-botones";
import { SeguimientoOrdenDialog, type ItemSeguimientoOrden, type GuiaRemisionSeguimiento } from "./seguimiento-orden-dialog";
import { VistaPreviaPdfDialog } from "./vista-previa-pdf-dialog";
import { EditarPlanEntregaDialog, type ItemPlanEntrega } from "./editar-plan-entrega-dialog";
import type { ResumenSolped } from "@/components/shared/resumen-solped-dialog";
import { prisma } from "@/lib/db/prisma";
import { formatDate, formatDateTime, formatMoneda, formatCantidad, fechaInputValue } from "@/lib/utils";
import {
  AREAS_EMPRESA,
  CATEGORIAS_COMPRA,
  IGV_TASA,
  NOMBRE_ORDEN,
  ROLES_APROBADOR_ESPECIAL,
  type CategoriaCompraCodigo,
} from "@/lib/constants/compras";
import { getUsuarioActual } from "@/lib/auth/session";
import {
  esComprador,
  estadoOrdenParaUsuario,
  firmaBloqueadaPorOrdenSecuencial,
  obtenerAprobadoresEspeciales,
  ordenEditableOAnulable,
  puedeAnularOrden,
  puedeEditarOrden,
  puedeSolicitarAnulacion,
  resolverAprobadorEfectivo,
  rolQueDebeDeshacerAnulacion,
  rolQueDebeFirmarAntes,
} from "@/lib/compras";
import type { EstadoDocumento, EstadoFirma } from "@prisma/client";

const ESTADO_LABEL: Record<EstadoDocumento, string> = {
  BORRADOR: "Borrador",
  PENDIENTE: "Pendiente VB",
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

const ESTADO_FIRMA_VARIANT: Record<EstadoFirma, "success" | "destructive" | "secondary"> = {
  PENDIENTE: "secondary",
  APROBADO: "success",
  RECHAZADO: "destructive",
};

const ESTADO_FIRMA_LABEL: Record<EstadoFirma, string> = {
  PENDIENTE: "Pendiente",
  APROBADO: "Aprobado",
  RECHAZADO: "Rechazado",
};

function nombreArea(valor: string) {
  return AREAS_EMPRESA.find((a) => a.valor === valor)?.nombre ?? valor;
}

function nombreRolEspecial(valor: string) {
  return ROLES_APROBADOR_ESPECIAL.find((r) => r.valor === valor)?.nombre ?? valor;
}

export default async function OrdenCompraDetallePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const orden = await prisma.ordenCompra.findUnique({
    where: { id },
    include: {
      proveedor: true,
      items: {
        include: {
          sku: true,
          solicitudPedidoItem: { include: { solicitudPedido: true } },
          ingresosAlmacenItem: { include: { ingresoAlmacen: true } },
          entregas: true,
        },
      },
      firmas: true,
      sustentos: { orderBy: { numero: "asc" } },
    },
  });

  if (!orden) notFound();

  const idsFirmantes = orden.firmas.map((f) => f.usuarioId).filter((v): v is string => !!v);

  const [usuario, aprobador, creador, aprobadoresEspeciales, usuariosFirmantes] = await Promise.all([
    getUsuarioActual(),
    orden.aprobadoPorId ? prisma.usuario.findUnique({ where: { id: orden.aprobadoPorId } }) : null,
    orden.creadoPorId ? prisma.usuario.findUnique({ where: { id: orden.creadoPorId } }) : null,
    obtenerAprobadoresEspeciales(),
    idsFirmantes.length > 0 ? prisma.usuario.findMany({ where: { id: { in: idsFirmantes } } }) : Promise.resolve([]),
  ]);
  const esAdmin = usuario?.roles.includes("ADMIN") ?? false;
  const usuarioFirmantePorId = new Map(usuariosFirmantes.map((u) => [u.id, u]));

  // Un aprobador especial puro (Carlos Gozzer/Juan Rioja/Jorge Quijano/
  // Pablo Díaz — no Comprador/ADMIN) solo puede ver esta orden si alguno de
  // sus roles es de los que ella requiere Y ya le toca el turno (pedido
  // explícito, 2026-12-02: "ni para consulta" ve las que no le tocan
  // todavía) — mismo criterio que filtra el listado, ver page.tsx.
  const esCompradorUsuario = usuario ? esComprador(usuario) : false;
  if (usuario && !esCompradorUsuario) {
    const misRolesEspeciales = (["GERENTE_RRHH", "GERENTE_SUPPLY", "DISTRICT_CONTROLLER", "GERENTE_GENERAL"] as const).filter(
      (rol) => resolverAprobadorEfectivo(rol, aprobadoresEspeciales)?.usuarioId === usuario.id
    );
    if (misRolesEspeciales.length > 0) {
      const puedeVerOrden = misRolesEspeciales.some(
        (rol) => orden.firmas.some((f) => f.rol === rol) && !firmaBloqueadaPorOrdenSecuencial(orden.firmas, rol)
      );
      if (!puedeVerOrden) notFound();
    }
  }
  // Mismo criterio que en el listado (ver estadoOrdenParaUsuario): si a
  // este usuario ya le toca "Aprobada" por su propia firma conjunta, el
  // Estatus principal no debe seguir mostrando "Pendiente VB".
  const estadoVisible = estadoOrdenParaUsuario(orden, usuario?.id, aprobadoresEspeciales);

  // Editar: quien la creó, o ADMIN (pedido explícito, 2026-12-18: ya no
  // cualquier Comprador, ver puedeEditarOrden) — en Borrador siempre, y en
  // PENDIENTE (pedido explícito,
  // 2026-11-25: incluso ya enviada a aprobación, no solo en Borrador) solo
  // mientras NINGUNA de sus firmas esté ya resuelta (pedido explícito,
  // 2026-12-16: antes bastaba con deshacer una sola firma para reabrir la
  // edición, aunque otras siguieran aprobadas/rechazadas sin deshacer —
  // ver ordenEditableOAnulable) — editarOrdenCompraAction borra sus firmas
  // y la devuelve a BORRADOR, para que se vuelva a enviar a propósito.
  const puedeEditar = !!usuario && ordenEditableOAnulable(orden) && puedeEditarOrden(usuario, orden);

  // "Editar plan de entrega" (pedido explícito, 2026-12-10): mismo permiso
  // que editar la orden completa, pero SIN la restricción de estado — a
  // propósito funciona incluso ya APROBADA, porque solo reprograma fechas/
  // cantidades de entrega, nunca ningún otro dato de la orden (ver
  // editarPlanEntregaOrdenCompraAction). Se oculta si el documento ya no
  // está activo (RECHAZADO/ANULADO), o si es una Orden de Servicio (pedido
  // explícito, 2026-12-11): el programa de entregas no le aplica, un
  // servicio no tiene una "entrega" física que programar.
  const puedeEditarPlanEntrega =
    !!usuario &&
    orden.categoria !== "SERVICIO" &&
    orden.estado !== "RECHAZADO" &&
    orden.estado !== "ANULADO" &&
    puedeEditarOrden(usuario, orden);

  // "Enviar a Aprobación": mismo criterio que editar, pero solo si todavía
  // no se envió — una orden que volvió a BORRADOR por deshacerse una firma
  // (o por haberse editado) ya tiene sus firmas (ver
  // enviarAprobacionOrdenCompraAction) y no pasa por acá, sigue el flujo
  // normal de firmas.
  const puedeEnviarAprobacion = puedeEditar && orden.firmas.length === 0;

  // Cerrar/reabrir una posición: exclusivo de Compradores/ADMIN, a
  // diferencia de editar la orden completa (acá no basta con ser quien la
  // creó) — ver cerrarPosicionOrdenCompraItemAction.
  const puedeCerrarPosiciones = !!usuario && esComprador(usuario);

  // Anular una OC/OS es solo para Compradores — ya no hay excepción para
  // el Gerente de Supply Chain (pedido explícito, 2026-12-02) — salvo
  // Juan Rioja, que no debe tener esta opción aunque sea Comprador (ver
  // puedeAnularOrden). Mismo criterio de estado que editar (ver
  // ordenEditableOAnulable): si ya tiene alguna firma resuelta, primero
  // hay que deshacerla(s) (ver anularFirmaOrdenCompraAction) — y solo
  // quien generó la orden puede anularla, ni siquiera otro Comprador puede
  // anular la de un compañero.
  const puedeAnular =
    !!usuario && puedeAnularOrden(usuario) && orden.creadoPorId === usuario.id && ordenEditableOAnulable(orden);

  // "Solicitar Anulación" (pedido explícito, 2026-12-16): cuando la orden
  // ya no es anulable directo (ver arriba), quien la generó puede pedir
  // que se avise, en orden de rango, a quien tenga que deshacer su firma
  // (ver puedeSolicitarAnulacion/rolQueDebeDeshacerAnulacion en
  // lib/compras.ts y la notificación en lib/notificaciones.ts).
  const puedeSolicitarAnulacionFlag = !!usuario && puedeSolicitarAnulacion(usuario, orden, usuario.id);
  const rolPendienteDeshacer = orden.anulacionSolicitada ? rolQueDebeDeshacerAnulacion(orden.firmas) : undefined;
  const esServicio = orden.categoria === "SERVICIO";

  // Firma(s) que el usuario actual puede resolver ahora mismo: la de su
  // propio rol especial si está pendiente, o — si es ADMIN y no tiene un
  // rol propio pendiente — la primera pendiente, como respaldo. Se excluye
  // cualquier firma cuyo turno todavía no llega según el orden secuencial
  // estricto (pedido explícito, 2026-12-02: RRHH → Gerente de Supply →
  // District Controller → Gerente General) — ver firmaBloqueadaPorOrdenSecuencial.
  const firmasPendientes = orden.firmas.filter(
    (f) => f.estado === "PENDIENTE" && !firmaBloqueadaPorOrdenSecuencial(orden.firmas, f.rol)
  );
  const firmaPropiaId = usuario
    ? firmasPendientes.find((f) => resolverAprobadorEfectivo(f.rol, aprobadoresEspeciales)?.usuarioId === usuario.id)?.id
    : undefined;
  // BORRADOR también cuenta: firmarOrdenCompraAction ya permite firmar ahí
  // (es justo la primera firma la que saca a la orden de BORRADOR), así que
  // el botón tiene que poder aparecer antes de que exista ninguna firma.
  const firmaQuePuedeUsar =
    orden.estado === "BORRADOR" || orden.estado === "PENDIENTE"
      ? (firmaPropiaId ?? (esAdmin && firmasPendientes.length > 0 ? firmasPendientes[0].id : undefined))
      : undefined;

  // Para el seguimiento: por cada línea, de qué solicitud vino y cuánto ya
  // se recibió en almacén (y con qué guía de remisión) — una línea puede
  // recibirse en más de un ingreso.
  const itemsSeguimiento: ItemSeguimientoOrden[] = orden.items.map((item) => {
    const cantidadRecibida = item.ingresosAlmacenItem.reduce((acc, ing) => acc + Number(ing.cantidad), 0);
    const ingresosConGuia = new Map<string, GuiaRemisionSeguimiento>();
    for (const ing of item.ingresosAlmacenItem) {
      const guiaRemision = ing.ingresoAlmacen.guiaRemision;
      if (!guiaRemision) continue;
      ingresosConGuia.set(ing.ingresoAlmacen.id, {
        ingresoId: ing.ingresoAlmacen.id,
        numero: guiaRemision,
        tieneArchivo: !!ing.ingresoAlmacen.guiaRemisionArchivo,
      });
    }
    const guiasRemision = [...ingresosConGuia.values()];
    return {
      id: item.id,
      codigo: item.sku.codigo,
      descripcion: item.sku.descripcion,
      descripcionServicio: item.descripcion,
      unidadMedida: item.sku.unidadMedida,
      cantidad: Number(item.cantidad),
      solicitud: item.solicitudPedidoItem
        ? { id: item.solicitudPedidoItem.solicitudPedidoId, numero: item.solicitudPedidoItem.solicitudPedido.numero }
        : null,
      guiasRemision,
      cantidadRecibida,
    };
  });

  // Para el diálogo "Editar plan de entrega": las entregas ANULADA quedan
  // así en cascada solo cuando la propia orden se anula (ver
  // anularOrdenCompraAction) — con la orden activa nunca debería haber
  // ninguna, pero se filtran igual por si acaso.
  const itemsPlanEntrega: ItemPlanEntrega[] = orden.items.map((item) => ({
    id: item.id,
    codigo: item.sku.codigo,
    descripcion: item.sku.descripcion,
    unidadMedida: item.unidadMedida ?? item.sku.unidadMedida,
    cantidad: Number(item.cantidad),
    entregas: item.entregas
      .filter((e) => e.estado !== "ANULADA")
      .map((e) => ({ cantidad: String(Number(e.cantidad)), fechaTentativa: fechaInputValue(e.fechaTentativa) })),
  }));

  // Para el "Ir a vista Solped" del seguimiento sin salir de esta pantalla:
  // un resumen (con su propia lista completa de productos) de cada
  // solicitud distinta referenciada por algún item de esta OC.
  const solpedIds = [...new Set(itemsSeguimiento.map((i) => i.solicitud?.id).filter((v): v is string => !!v))];
  const solicitudesReferenciadas =
    solpedIds.length > 0
      ? await prisma.solicitudPedido.findMany({
          where: { id: { in: solpedIds } },
          include: { items: { include: { sku: true } } },
        })
      : [];
  const resumenesSolpeds: Record<string, ResumenSolped> = {};
  for (const sp of solicitudesReferenciadas) {
    resumenesSolpeds[sp.id] = {
      id: sp.id,
      numero: sp.numero,
      categoriaLabel: CATEGORIAS_COMPRA.find((c) => c.valor === sp.categoria)?.nombre ?? sp.categoria,
      esServicio: sp.categoria === "SERVICIO",
      area: nombreArea(sp.area),
      fecha: formatDate(sp.fecha),
      estadoLabel: ESTADO_LABEL[sp.estado],
      items: sp.items.map((item) => ({
        codigo: item.sku.codigo,
        descripcion: item.sku.descripcion,
        descripcionServicio: item.descripcion,
        unidadMedida: item.unidadMedida,
        cantidad: Number(item.cantidad),
      })),
    };
  }

  const vencida = orden.tipoOrden === "ABIERTA" && !!orden.vigenteHasta && orden.vigenteHasta < new Date();
  const descripcionTipoOrden =
    orden.tipoOrden === "ABIERTA"
      ? ` · Abierta, vigente hasta ${orden.vigenteHasta ? formatDate(orden.vigenteHasta) : "—"}${vencida ? " (VENCIDA)" : ""}`
      : " · Estándar";

  return (
    // Pedido explícito: toda la página sale en mayúscula (solo visual, vía
    // CSS -- no cambia el dato real ni lo que se envía al servidor).
    <div className="space-y-6 uppercase">
      <PageHeader
        titulo={`${NOMBRE_ORDEN[orden.categoria as CategoriaCompraCodigo]} ${orden.numero}`}
        descripcion={`${orden.proveedor.razonSocial} · ${formatDate(orden.fecha)}${descripcionTipoOrden}`}
        acciones={
          <div className="flex gap-2">
            <AnteriorBoton />
            {puedeEditar && (
              <Button variant="outline" asChild>
                <Link href={`/logistica/ordenes-compra/${orden.id}/editar`}>
                  <Pencil className="mr-2 h-4 w-4" />
                  Editar
                </Link>
              </Button>
            )}
            {puedeEditarPlanEntrega && (
              <EditarPlanEntregaDialog ordenId={orden.id} numero={orden.numero} items={itemsPlanEntrega} />
            )}
            {puedeEnviarAprobacion && <EnviarAprobacionBoton id={orden.id} numero={orden.numero} />}
            {firmaQuePuedeUsar && (
              <FirmarOrdenBotones
                id={orden.id}
                numero={orden.numero}
                rolLabel={nombreRolEspecial(orden.firmas.find((f) => f.id === firmaQuePuedeUsar)!.rol)}
              />
            )}
            {puedeAnular && (
              <AnularOrdenBoton id={orden.id} numero={orden.numero} redirectTo="/logistica/ordenes-compra" />
            )}
            {puedeSolicitarAnulacionFlag && <SolicitarAnulacionBoton id={orden.id} numero={orden.numero} />}
            {orden.estado === "APROBADO" ? (
              <Button variant="outline" asChild>
                <a href={`/api/pdf/orden-compra/${orden.id}`} target="_blank" rel="noopener noreferrer">
                  <FileDown className="mr-2 h-4 w-4" />
                  Descargar PDF
                </a>
              </Button>
            ) : (
              <VistaPreviaPdfDialog
                ordenId={orden.id}
                numero={orden.numero}
                usuarioNombre={usuario ? `${usuario.nombres} ${usuario.apellidos}` : "—"}
              />
            )}
            <SeguimientoOrdenDialog
              numero={orden.numero}
              fecha={formatDate(orden.fecha)}
              responsable={creador ? `${creador.nombres} ${creador.apellidos}` : "—"}
              fechaCreacion={formatDateTime(orden.createdAt)}
              fechaAprobacion={orden.fechaAprobacion ? formatDateTime(orden.fechaAprobacion) : null}
              aprobadoPor={aprobador ? `${aprobador.nombres} ${aprobador.apellidos}` : null}
              esServicio={esServicio}
              items={itemsSeguimiento}
              resumenesSolpeds={resumenesSolpeds}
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
            <Badge variant={ESTADO_VARIANT[estadoVisible]}>{ESTADO_LABEL[estadoVisible]}</Badge>
          </div>
          <div>
            <p className="text-muted-foreground">Categoría</p>
            <p className="font-medium">
              {CATEGORIAS_COMPRA.find((c) => c.valor === orden.categoria)?.nombre ?? orden.categoria}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">Proveedor</p>
            <p className="font-medium">{orden.proveedor.razonSocial}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Generado por</p>
            <p className="font-medium">{creador ? `${creador.nombres} ${creador.apellidos}` : "—"}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Fecha</p>
            <p className="font-medium">{formatDate(orden.fecha)}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Hora</p>
            <p className="font-medium">{orden.hora ?? "—"}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Moneda</p>
            <p className="font-medium">{orden.moneda}</p>
          </div>
          {orden.fechaEntrega && (
            <div>
              <p className="text-muted-foreground">Fecha de entrega</p>
              <p className="font-medium">{formatDate(orden.fechaEntrega)}</p>
            </div>
          )}
          {orden.condicionPago && (
            <div>
              <p className="text-muted-foreground">Condición de pago</p>
              <p className="font-medium">{orden.condicionPago}</p>
            </div>
          )}
          {orden.lugarEntrega && (
            <div>
              <p className="text-muted-foreground">Lugar de entrega</p>
              <p className="font-medium">{orden.lugarEntrega}</p>
            </div>
          )}
          {orden.observaciones && (
            <div className="sm:col-span-2 lg:col-span-4">
              <p className="text-muted-foreground">Comentario</p>
              <p className="font-medium">{orden.observaciones}</p>
            </div>
          )}
          {orden.sustentos.length > 0 ? (
            <div className="sm:col-span-2 lg:col-span-4">
              <p className="text-muted-foreground">Sustento{orden.sustentos.length > 1 ? "s" : ""}</p>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {orden.sustentos.map((s) => (
                  <a
                    key={s.id}
                    href={`/api/logistica/ordenes-compra/sustento/${s.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium underline underline-offset-2"
                  >
                    {orden.sustentos.length > 1 ? `${s.numero}. ` : ""}
                    {s.nombreArchivo}
                  </a>
                ))}
              </div>
            </div>
          ) : (
            orden.archivo && (
              <div>
                <p className="text-muted-foreground">Sustento</p>
                <a
                  href={`/api/logistica/ordenes-compra/${orden.id}/sustento`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium underline underline-offset-2"
                >
                  {orden.nombreArchivo ?? "Ver archivo"}
                </a>
              </div>
            )
          )}
          {aprobador && orden.fechaAprobacion && (
            <div>
              <p className="text-muted-foreground">
                {orden.estado === "RECHAZADO" ? "Rechazada por" : orden.estado === "ANULADO" ? "Anulada por" : "Aprobada por"}
              </p>
              <p className="font-medium">
                {aprobador.nombres} {aprobador.apellidos}
              </p>
              <p className="text-xs text-muted-foreground">{formatDateTime(orden.fechaAprobacion)}</p>
            </div>
          )}
          {orden.comentarioRechazo && (
            <div className="sm:col-span-2 lg:col-span-4">
              <p className="text-muted-foreground">{orden.estado === "ANULADO" ? "Motivo de la anulación" : "Motivo del rechazo"}</p>
              <p className="font-medium">{orden.comentarioRechazo}</p>
            </div>
          )}
          {orden.anulacionSolicitada && (
            <div className="sm:col-span-2 lg:col-span-4">
              <p className="text-muted-foreground">Anulación solicitada</p>
              <p className="font-medium">
                {rolPendienteDeshacer
                  ? `Pendiente de que ${nombreRolEspecial(rolPendienteDeshacer)} deshaga su aprobación`
                  : "Ya no quedan firmas por deshacer — puede anularse directo"}
              </p>
              {orden.anulacionSolicitadaMotivo && <p className="text-sm">Motivo: {orden.anulacionSolicitadaMotivo}</p>}
              {orden.anulacionSolicitadaFecha && (
                <p className="text-xs text-muted-foreground">{formatDateTime(orden.anulacionSolicitadaFecha)}</p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {orden.firmas.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Aprobaciones requeridas</CardTitle>
            <p className="text-sm text-muted-foreground">
              Según el monto de la orden{orden.firmas.some((f) => f.rol === "GERENTE_RRHH") ? " y por haberla generado alguien de RRHH" : ""},
              necesita la firma de estos roles antes de quedar aprobada.
            </p>
          </CardHeader>
          <CardContent className="space-y-3">
            {orden.firmas.map((firma) => {
              const firmante = firma.usuarioId ? usuarioFirmantePorId.get(firma.usuarioId) : null;
              return (
                <div key={firma.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
                  <div className="flex items-center gap-2">
                    {firma.estado === "PENDIENTE" ? (
                      <Clock className="h-4 w-4 text-muted-foreground" />
                    ) : firma.estado === "APROBADO" ? (
                      <Check className="h-4 w-4 text-green-700" />
                    ) : (
                      <XIcon className="h-4 w-4 text-destructive" />
                    )}
                    <div>
                      <p className="text-sm font-medium">{nombreRolEspecial(firma.rol)}</p>
                      {firmante ? (
                        <p className="text-xs text-muted-foreground">
                          {firmante.nombres} {firmante.apellidos}
                          {firma.fecha ? ` · ${formatDateTime(firma.fecha)}` : ""}
                        </p>
                      ) : firma.estado === "PENDIENTE" ? (
                        <p className="text-xs text-muted-foreground">
                          {(() => {
                            const rolAntes = rolQueDebeFirmarAntes(orden.firmas, firma.rol);
                            return rolAntes
                              ? `Sin resolver — a la espera de que firme primero ${nombreRolEspecial(rolAntes)}`
                              : "Sin resolver";
                          })()}
                        </p>
                      ) : null}
                      {firma.comentario && <p className="text-xs text-muted-foreground">&quot;{firma.comentario}&quot;</p>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {(firma.estado === "APROBADO" || firma.estado === "RECHAZADO") && firma.usuarioId === usuario?.id && (
                      <AnularFirmaBoton
                        id={orden.id}
                        firmaId={firma.id}
                        numero={orden.numero}
                        rolLabel={nombreRolEspecial(firma.rol)}
                        estadoFirma={firma.estado}
                      />
                    )}
                    <Badge variant={ESTADO_FIRMA_VARIANT[firma.estado]}>{ESTADO_FIRMA_LABEL[firma.estado]}</Badge>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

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
                  {esServicio && <TableHead className="min-w-[220px]">Descripción del servicio</TableHead>}
                  <TableHead>Solicitud de Pedido</TableHead>
                  <TableHead>Centro de costo</TableHead>
                  <TableHead>Campo</TableHead>
                  <TableHead className="text-right">Cantidad</TableHead>
                  <TableHead className="text-right">P. Unit.</TableHead>
                  <TableHead>Gravado</TableHead>
                  <TableHead className="text-right">Subtotal</TableHead>
                  {!esServicio && <TableHead>Posición</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {orden.items.map((item) => {
                  const cantidadRecibida = item.ingresosAlmacenItem.reduce((acc, ing) => acc + Number(ing.cantidad), 0);
                  const quedaPendiente = !item.cerrado && cantidadRecibida < Number(item.cantidad);
                  return (
                  <TableRow key={item.id}>
                    <TableCell className="font-medium">{item.sku.codigo}</TableCell>
                    <TableCell>{item.sku.descripcion}</TableCell>
                    {esServicio && (
                      <TableCell className="max-w-xs whitespace-pre-wrap">{item.descripcion || "—"}</TableCell>
                    )}
                    <TableCell>
                      {item.solicitudPedidoItem ? (
                        <Link
                          href={`/logistica/solicitudes-pedido/${item.solicitudPedidoItem.solicitudPedidoId}`}
                          className="underline underline-offset-2"
                        >
                          {item.solicitudPedidoItem.solicitudPedido.numero}
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell>{nombreArea(item.centroCosto)}</TableCell>
                    <TableCell>{item.campo ?? "—"}</TableCell>
                    <TableCell className="text-right">
                      {formatCantidad(Number(item.cantidad))} {item.unidadMedida ?? item.sku.unidadMedida}
                    </TableCell>
                    <TableCell className="text-right">{formatMoneda(item.precioUnitario.toString(), orden.moneda)}</TableCell>
                    <TableCell>{item.gravado ? "Sí" : "No"}</TableCell>
                    <TableCell className="text-right font-medium">
                      {formatMoneda(item.subtotal.toString(), orden.moneda)}
                    </TableCell>
                    {!esServicio && (
                      <TableCell>
                        <div className="flex items-center gap-2">
                          {item.cerrado ? (
                            <Badge variant="destructive">Cerrado</Badge>
                          ) : cantidadRecibida > 0 ? (
                            <Badge variant="secondary">Parcial</Badge>
                          ) : null}
                          {puedeCerrarPosiciones &&
                            (item.cerrado ? (
                              <ReabrirPosicionBoton itemId={item.id} codigo={item.sku.codigo} />
                            ) : (
                              quedaPendiente && <CerrarPosicionBoton itemId={item.id} codigo={item.sku.codigo} />
                            ))}
                        </div>
                        {item.cerrado && item.motivoCierre && (
                          <p className="mt-1 text-xs text-muted-foreground">&quot;{item.motivoCierre}&quot;</p>
                        )}
                      </TableCell>
                    )}
                  </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <div className="flex flex-col items-end gap-1 border-t pt-4 text-sm">
            <p>
              Subtotal: <span className="font-medium">{formatMoneda(orden.subtotal.toString(), orden.moneda)}</span>
            </p>
            <p>
              IGV ({Math.round(IGV_TASA * 100)}%):{" "}
              <span className="font-medium">{formatMoneda(orden.igv.toString(), orden.moneda)}</span>
            </p>
            <p className="text-base">
              Total compra:{" "}
              <span className="font-semibold text-primary">{formatMoneda(orden.montoTotal.toString(), orden.moneda)}</span>
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
