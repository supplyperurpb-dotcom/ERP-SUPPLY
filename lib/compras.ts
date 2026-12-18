import type { AreaEmpresa, EstadoDocumento, EstadoFirma, Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { ROLES, type RolNombre } from "@/lib/auth/constants";
import { maximoNumero } from "@/lib/utils";
import {
  TIPO_CAMBIO_USD_APROBACION,
  PREFIJO_ORDEN,
  CORRELATIVO_INICIAL_ORDEN,
  type AreaEmpresaCodigo,
  type CategoriaCompraCodigo,
  type RolAprobadorEspecialCodigo,
} from "@/lib/constants/compras";

// Programa de Entregas (pedido explícito, 2026-12-10; no aplica a
// Servicio, pedido explícito, 2026-12-11): valida que cada línea tenga
// programada EXACTAMENTE su cantidad total — pero solo para categoría
// COMPRA, ya que un servicio no tiene una "entrega" física que programar
// (los 3 formularios ni muestran el paso para esa categoría, y siempre
// mandan `entregas: []`). Se usa donde la categoría real de la orden solo
// se conoce DESPUÉS de validar el schema (Zod no la tiene en el payload):
// crearOrdenCompraAction (la deriva de la Solped), editarOrdenCompraAction
// y editarPlanEntregaOrdenCompraAction (ya la tienen de la BD).
export function programaEntregaCompleto(
  categoria: CategoriaCompraCodigo,
  items: { cantidad: number; entregas: { cantidad: number }[] }[]
): boolean {
  if (categoria === "SERVICIO") return true;
  return items.every((item) => {
    const programado = Math.round(item.entregas.reduce((acc, e) => acc + e.cantidad, 0) * 1000) / 1000;
    const cantidad = Math.round(item.cantidad * 1000) / 1000;
    return programado === cantidad;
  });
}

// Siguiente número de OC/OS: un solo correlativo COMPARTIDO entre Compra y
// Servicio (pedido explícito, 2026-11-27) — ej. OC-4660, OC-4661, OS-4662;
// antes cada categoría tenía su propia serie independiente. Solo cambia el
// prefijo según la categoría; el número sigue el máximo ya usado por
// CUALQUIERA de los 2 prefijos, nunca solo el de esta categoría — por eso
// `numerosExistentes` debe traer los números de ambas (ver los call sites).
// Mismo piso CORRELATIVO_INICIAL_ORDEN de siempre, para continuar la
// numeración que ya se usaba fuera del sistema.
export function siguienteNumeroOrden(numerosExistentes: string[], categoria: CategoriaCompraCodigo): string {
  const prefijo = PREFIJO_ORDEN[categoria];
  const maximoCompartido = Math.max(...Object.values(PREFIJO_ORDEN).map((p) => maximoNumero(numerosExistentes, p)));
  const siguiente = Math.max(maximoCompartido, CORRELATIVO_INICIAL_ORDEN - 1) + 1;
  return `${prefijo}${String(siguiente).padStart(9, "0")}`;
}

type Db = PrismaClient | Prisma.TransactionClient;

// Único permiso habilitado para "cerrar posición" (Solped y OC/OS) y para
// crear/editar Órdenes de compra y servicio (ver RolNombre.COMPRADORES).
// ADMIN siempre lo cumple, como con cualquier otro permiso del sistema.
export function esComprador(usuario: { roles: RolNombre[] }): boolean {
  return usuario.roles.includes(ROLES.ADMIN) || usuario.roles.includes(ROLES.COMPRADORES);
}

// ADMIN, o cualquiera de área Supply Chain — el único tramo sin
// restricción de área en todo el módulo de Compras (crear Directa/Abierta,
// jalar ítems de Solped de cualquier área, ver el Programa de Entregas
// completo, etc.). Un usuario de otra área (RRHH, Producción, etc.) queda
// acotado a lo de su propia área en cada uno de esos puntos — ver
// puedeCrearOrdenDirecta, puedeCrearOrdenAbierta, areaRestringidaParaJalarSolped
// y areaRestringidaDelUsuario más abajo, y obtenerOrdenesCompraVisibles.
function tieneAccesoSinRestriccionDeArea(usuario: { roles: RolNombre[]; area: string | null }): boolean {
  return usuario.roles.includes(ROLES.ADMIN) || usuario.area === "SUPPLY_CHAIN";
}

// Una orden Directa (sin Solped de origen) — pedido explícito, 2026-12-16.
export function puedeCrearOrdenDirecta(usuario: { roles: RolNombre[]; area: string | null }): boolean {
  return esComprador(usuario) && tieneAccesoSinRestriccionDeArea(usuario);
}

// Una orden Abierta (tipoOrden ABIERTA, con vigencia) incluso viniendo de
// una Solped — pedido explícito, 2026-12-16: un Comprador de otra área
// solo puede emitir Estándar.
export function puedeCrearOrdenAbierta(usuario: { roles: RolNombre[]; area: string | null }): boolean {
  return esComprador(usuario) && tieneAccesoSinRestriccionDeArea(usuario);
}

// Qué área usar como filtro al jalar ítems pendientes de Solped hacia una
// OC/OS (ver calcularSolicitudesConPendientes): null = sin restricción (ve
// Solpeds de cualquier área), para ADMIN y Compradores de Supply Chain —
// un Comprador de otra área solo debe ver (y poder jalar) ítems de Solpeds
// de su propia área, pedido explícito, 2026-12-16.
export function areaRestringidaParaJalarSolped(usuario: { roles: RolNombre[]; area: string | null }): AreaEmpresaCodigo | null {
  if (tieneAccesoSinRestriccionDeArea(usuario)) return null;
  return (usuario.area as AreaEmpresaCodigo) ?? null;
}

// Qué área usar como filtro general (no específico de Comprador): null =
// sin restricción (ADMIN o área Supply Chain), para cualquier otro usuario
// el área propia — usado por el Programa de Entregas (pedido explícito,
// 2026-12-16: un usuario que no es de Supply Chain solo debe ver las OC/OS
// generadas por alguien de su misma área; en RRHH, solo las de RRHH).
export function areaRestringidaDelUsuario(usuario: { roles: RolNombre[]; area: string | null }): AreaEmpresaCodigo | null {
  if (tieneAccesoSinRestriccionDeArea(usuario)) return null;
  return (usuario.area as AreaEmpresaCodigo) ?? null;
}

// Ids de todos los usuarios de un área puntual — para filtrar por
// OrdenCompra.creadoPorId (que no tiene relación Prisma declarada, ver
// comentario en obtenerOrdenesCompraVisibles).
export async function idsUsuariosDeArea(area: AreaEmpresaCodigo, db: Db = prisma): Promise<string[]> {
  return (await db.usuario.findMany({ where: { area: area as AreaEmpresa }, select: { id: true } })).map((u) => u.id);
}

// Verificación del lado del servidor (no solo ocultar la opción en la UI,
// pedido explícito, 2026-12-16) de que ningún ítem de Solped que se está
// jalando hacia una OC/OS pertenezca a una Solped fuera del área permitida
// del Comprador (ver areaRestringidaParaJalarSolped). Null = sin problema.
export async function validarAreaItemsSolped(
  db: Db,
  idsItems: string[],
  usuario: { roles: RolNombre[]; area: string | null }
): Promise<string | null> {
  const areaRestringida = areaRestringidaParaJalarSolped(usuario);
  if (!areaRestringida || idsItems.length === 0) return null;

  const items = await db.solicitudPedidoItem.findMany({
    where: { id: { in: idsItems } },
    include: { solicitudPedido: { select: { area: true, numero: true } } },
  });
  const fueraDeArea = items.find((i) => i.solicitudPedido.area !== areaRestringida);
  if (fueraDeArea) {
    return `No tienes permiso para jalar ítems de la solicitud ${fueraDeArea.solicitudPedido.numero}: es de otra área.`;
  }
  return null;
}

// Valor "Packing" de la lista de Campo (ver lib/listas.ts, CAMPO): solo lo
// deben poder ver/elegir los compradores y Carlos Gozzer (aprobador de
// Supply Chain) — pedido explícito del cliente, 2026-11-12. Usa el mismo
// email que EMAIL_APROBADOR_GENERAL_ACOTADO_A_SU_AREA más abajo.
export function puedeVerCampoPacking(usuario: { roles: RolNombre[]; email: string }): boolean {
  return esComprador(usuario) || usuario.email === EMAIL_APROBADOR_GENERAL_ACOTADO_A_SU_AREA;
}

// Excepción puntual de una sola persona (pedido explícito, 2026-12-01):
// Juan Rioja es Comprador (crea/edita OC/OS, cierra posiciones) pero no
// debe tener la opción de ANULAR órdenes — no es un rol nuevo, mismo
// patrón de "email hardcodeado" que EMAIL_APROBADOR_GENERAL_ACOTADO_A_SU_AREA.
const EMAIL_SIN_ANULAR_ORDEN = "juan.rioja@rpb.interno";

export function puedeAnularOrden(usuario: { roles: RolNombre[]; email: string }): boolean {
  if (usuario.email === EMAIL_SIN_ANULAR_ORDEN) return false;
  return esComprador(usuario);
}

// Puede editar (datos generales, líneas, plan de entrega, sustentos,
// enviar a aprobación): quien la creó, o un ADMIN (respaldo general).
// Pedido explícito (2026-12-18): un Comprador ya NO puede editar las
// órdenes generadas por otro Comprador, solo las propias — antes
// cualquier Comprador podía editar la de cualquier otro.
export function puedeEditarOrden(usuario: { id: string; roles: RolNombre[] }, orden: { creadoPorId: string | null }): boolean {
  return usuario.roles.includes(ROLES.ADMIN) || orden.creadoPorId === usuario.id;
}

// Si al menos una firma de la orden ya está resuelta (APROBADO o
// RECHAZADO), sin deshacer — pedido explícito, 2026-12-16: editar o
// anular una orden PENDIENTE ya no basta con que el estado sea PENDIENTE;
// hace falta que TODAS sus firmas sigan sin resolver (o que ya no tenga
// ninguna, es decir Borrador limpio). Antes bastaba con deshacer UNA sola
// firma (una aprobación o, desde el 2026-12-15, un rechazo) para que la
// orden volviera a ser editable/anulable aunque otras firmas siguieran
// resueltas sin deshacer — ver anularFirmaOrdenCompraAction.
export function tieneAlgunaFirmaResuelta(firmas: { estado: string }[]): boolean {
  return firmas.some((f) => f.estado !== "PENDIENTE");
}

// Una OC/OS se puede editar o anular en Borrador siempre, y en PENDIENTE
// solo mientras ninguna de sus firmas esté ya resuelta (ver
// tieneAlgunaFirmaResuelta) — en APROBADO/RECHAZADO/ANULADO, nunca.
export function ordenEditableOAnulable(orden: { estado: string; firmas: { estado: string }[] }): boolean {
  if (orden.estado === "BORRADOR") return true;
  if (orden.estado === "PENDIENTE") return !tieneAlgunaFirmaResuelta(orden.firmas);
  return false;
}

// "Solicitar Anulación" (pedido explícito, 2026-12-16): cuando una orden
// ya no es editable/anulable directo porque tiene alguna firma resuelta
// sin deshacer (APROBADA del todo, o PENDIENTE con alguna firma ya
// resuelta), quien la generó puede pedir que se la avisen a los
// aprobadores que deben deshacer su firma — ver
// solicitarAnulacionOrdenCompraAction/rolQueDebeDeshacerAnulacion. No
// aplica a RECHAZADO/ANULADO (ya son estados terminales, sin firma que
// deshacer vía este flujo), ni si ya es editable/anulable directo (no
// hace falta pedir nada), ni si ya hay una solicitud activa.
export function puedeSolicitarAnulacion(
  usuario: { roles: RolNombre[]; email: string },
  orden: { estado: string; firmas: { estado: string }[]; creadoPorId: string | null; anulacionSolicitada: boolean },
  usuarioId: string
): boolean {
  if (orden.estado !== "APROBADO" && orden.estado !== "PENDIENTE") return false;
  if (ordenEditableOAnulable(orden)) return false;
  if (orden.anulacionSolicitada) return false;
  return puedeAnularOrden(usuario) && orden.creadoPorId === usuarioId;
}

export type ItemPendiente = {
  id: string; // SolicitudPedidoItem.id
  skuId: string;
  codigo: string;
  descripcion: string;
  cantidad: number; // cantidad solicitada originalmente
  cantidadJalada: number;
  cantidadPendiente: number;
  unidadMedida: string;
  centroCosto: string;
  campo: string | null;
  // Solo para categoría Servicio: detalle puntual del servicio (el campo
  // `descripcion` de arriba es el nombre del SKU, p. ej. "Apicultura").
  descripcionServicio: string | null;
};

export type SolicitudConPendientes = {
  id: string;
  numero: string;
  categoria: CategoriaCompraCodigo;
  area: string;
  fecha: Date;
  fechaNecesidad: Date;
  tipoNecesidad: string;
  solicitanteId: string | null;
  justificacion: string | null;
  items: ItemPendiente[];
};

// Cantidad "jalada" de un SolicitudPedidoItem = suma de OrdenCompraItem.cantidad
// de todas las OC que lo referencian, EXCLUYENDO las rechazadas/anuladas (esas
// liberan la cantidad de vuelta al pool de pendientes). Pendiente = cantidad
// solicitada - jalada. Solo se listan solicitudes con al menos un item con
// pendiente > 0, y solo esos items (los ya completados no aparecen).
//
// `categoria`, si se pasa, restringe a solicitudes COMPRA o SERVICIO: una OC
// solo puede jalar de solicitudes COMPRA, una OS solo de SERVICIO, nunca
// mezcladas en un mismo documento.
//
// `areaRestringida`, si se pasa (pedido explícito, 2026-12-16: un Comprador
// que no es de Supply Chain, ver puedeCrearOrdenDirecta/puedeCrearOrdenAbierta,
// solo debe poder jalar ítems de Solpeds de su propia área al armar una OC/OS
// "Con Solped" — no de cualquier área), restringe a solicitudes de esa
// Gerencia (SolicitudPedido.area) exclusivamente.
export async function calcularSolicitudesConPendientes(
  db: Db = prisma,
  categoria?: CategoriaCompraCodigo,
  areaRestringida?: AreaEmpresaCodigo | null
): Promise<SolicitudConPendientes[]> {
  // Solo las solicitudes APROBADAS pueden jalarse hacia una OC: las que
  // están en borrador/pendiente de aprobación o fueron rechazadas, no.
  const solicitudes = await db.solicitudPedido.findMany({
    where: {
      estado: "APROBADO",
      ...(categoria ? { categoria } : {}),
      ...(areaRestringida ? { area: areaRestringida as AreaEmpresa } : {}),
    },
    include: { items: { include: { sku: true } } },
    orderBy: { fecha: "asc" },
  });

  const itemIds = solicitudes.flatMap((s) => s.items.map((i) => i.id));
  if (itemIds.length === 0) return [];

  const jaladoPorItem = await db.ordenCompraItem.groupBy({
    by: ["solicitudPedidoItemId"],
    where: {
      solicitudPedidoItemId: { in: itemIds },
      ordenCompra: { estado: { notIn: ["RECHAZADO", "ANULADO"] } },
    },
    _sum: { cantidad: true },
  });
  const jaladoMap = new Map(jaladoPorItem.map((j) => [j.solicitudPedidoItemId as string, Number(j._sum.cantidad ?? 0)]));

  const resultado: SolicitudConPendientes[] = [];
  for (const solicitud of solicitudes) {
    const items: ItemPendiente[] = [];
    for (const item of solicitud.items) {
      // Una línea RECHAZADA (ver EstadoItemSolicitud) o con la posición
      // cerrada (ver esComprador) nunca está disponible para jalar a una
      // OC, sin importar cuánto quede sin jalar.
      if (item.estado === "RECHAZADO" || item.cerrado) continue;
      const cantidad = Number(item.cantidad);
      const cantidadJalada = jaladoMap.get(item.id) ?? 0;
      const cantidadPendiente = Math.round((cantidad - cantidadJalada) * 1000) / 1000;
      if (cantidadPendiente <= 0) continue;
      items.push({
        id: item.id,
        skuId: item.skuId,
        codigo: item.sku.codigo,
        descripcion: item.sku.descripcion,
        cantidad,
        cantidadJalada,
        cantidadPendiente,
        unidadMedida: item.unidadMedida,
        centroCosto: item.centroCosto,
        campo: item.campo,
        descripcionServicio: item.descripcion,
      });
    }
    if (items.length === 0) continue;
    resultado.push({
      id: solicitud.id,
      numero: solicitud.numero,
      categoria: solicitud.categoria as CategoriaCompraCodigo,
      area: solicitud.area,
      fecha: solicitud.fecha,
      fechaNecesidad: solicitud.fechaNecesidad,
      tipoNecesidad: solicitud.tipoNecesidad,
      solicitanteId: solicitud.solicitanteId,
      justificacion: solicitud.justificacion,
      items,
    });
  }
  return resultado;
}

// Pendiente de UN item puntual, usado para validar en el momento de guardar
// una OC (dentro de la misma transacción, para evitar condiciones de
// carrera entre dos personas jalando el mismo item a la vez). Devuelve 0 si
// la solicitud dueña del item no está APROBADA o si la línea puntual fue
// RECHAZADA, mismo criterio que calcularSolicitudesConPendientes.
export async function cantidadPendiente(solicitudPedidoItemId: string, db: Db = prisma): Promise<number> {
  const item = await db.solicitudPedidoItem.findUnique({
    where: { id: solicitudPedidoItemId },
    include: { solicitudPedido: true },
  });
  if (!item || item.solicitudPedido.estado !== "APROBADO" || item.estado === "RECHAZADO" || item.cerrado) return 0;
  const jalado = await db.ordenCompraItem.aggregate({
    where: { solicitudPedidoItemId, ordenCompra: { estado: { notIn: ["RECHAZADO", "ANULADO"] } } },
    _sum: { cantidad: true },
  });
  return Number(item.cantidad) - Number(jalado._sum.cantidad ?? 0);
}

// Categoría (COMPRA/SERVICIO) de la solicitud dueña de un item, usada para
// impedir que una misma OC/OS mezcle items de ambas categorías.
export async function categoriaDeItem(
  solicitudPedidoItemId: string,
  db: Db = prisma
): Promise<CategoriaCompraCodigo | null> {
  const item = await db.solicitudPedidoItem.findUnique({
    where: { id: solicitudPedidoItemId },
    include: { solicitudPedido: { select: { categoria: true } } },
  });
  return item ? (item.solicitudPedido.categoria as CategoriaCompraCodigo) : null;
}

export type AprobadorAreaInfo = {
  area: AreaEmpresaCodigo;
  usuarioId: string;
  nombre: string;
  email: string;
};

// Mapa área -> usuario responsable de aprobar las solicitudes de pedido de
// esa área (p. ej. el Gerente de Producción aprueba las de PRODUCCION).
export async function obtenerAprobadoresArea(db: Db = prisma): Promise<AprobadorAreaInfo[]> {
  const aprobadores = await db.aprobadorArea.findMany();
  if (aprobadores.length === 0) return [];
  const usuarios = await db.usuario.findMany({
    where: { id: { in: aprobadores.map((a) => a.usuarioId) } },
  });
  const usuarioPorId = new Map(usuarios.map((u) => [u.id, u]));
  return aprobadores
    .map((a) => {
      const usuario = usuarioPorId.get(a.usuarioId);
      if (!usuario) return null;
      return {
        area: a.area as AreaEmpresaCodigo,
        usuarioId: usuario.id,
        nombre: `${usuario.nombres} ${usuario.apellidos}`,
        email: usuario.email,
      };
    })
    .filter((a): a is AprobadorAreaInfo => a !== null);
}

// Carlos Gozzer (Gerente de Supply Chain) tiene el rol APROBADOR_GENERAL
// por las Órdenes de Compra/Servicio (ver rolesFirmaRequeridos y
// AprobadorEspecial más abajo, que no cambian por esto), pero para
// Solicitudes de pedido su alcance debe quedar acotado solo a su propia
// área (SUPPLY_CHAIN) — pedido explícito del cliente, no una limitación
// general del rol.
const EMAIL_APROBADOR_GENERAL_ACOTADO_A_SU_AREA = "carlos.gozzer@rpb.interno";

// Un ADMIN puede aprobar/rechazar cualquier solicitud, de cualquier área.
// Un APROBADOR_GENERAL (Gerente de Supply, District Controller, Gerente
// General) también, salvo el caso de arriba; cualquier otro usuario solo
// puede hacerlo si es el aprobador configurado para esa área puntual (lo
// que ya cubre a Carlos Gozzer para SUPPLY_CHAIN).
export function puedeAprobarSolicitud({
  usuarioId,
  email,
  roles,
  area,
  aprobadoresPorArea,
}: {
  usuarioId: string;
  email: string;
  roles: RolNombre[];
  area: string;
  aprobadoresPorArea: Map<string, string>;
}): boolean {
  if (roles.includes(ROLES.ADMIN)) return true;
  if (roles.includes(ROLES.APROBADOR_GENERAL) && email !== EMAIL_APROBADOR_GENERAL_ACOTADO_A_SU_AREA) return true;
  return aprobadoresPorArea.get(area) === usuarioId;
}

export type AprobadorEspecialInfo = {
  rol: RolAprobadorEspecialCodigo;
  usuarioId: string;
  nombre: string;
  email: string;
  enVacaciones: boolean;
};

// Mapa rol especial -> usuario que lo ocupa (ver AprobadorEspecial).
export async function obtenerAprobadoresEspeciales(db: Db = prisma): Promise<AprobadorEspecialInfo[]> {
  const aprobadores = await db.aprobadorEspecial.findMany();
  if (aprobadores.length === 0) return [];
  const usuarios = await db.usuario.findMany({
    where: { id: { in: aprobadores.map((a) => a.usuarioId) } },
  });
  const usuarioPorId = new Map(usuarios.map((u) => [u.id, u]));
  return aprobadores
    .map((a) => {
      const usuario = usuarioPorId.get(a.usuarioId);
      if (!usuario) return null;
      return {
        rol: a.rol as RolAprobadorEspecialCodigo,
        usuarioId: usuario.id,
        nombre: `${usuario.nombres} ${usuario.apellidos}`,
        email: usuario.email,
        enVacaciones: usuario.enVacaciones,
      };
    })
    .filter((a): a is AprobadorEspecialInfo => a !== null);
}

// Cadena de reemplazo por vacaciones (pedido explícito, 2026-11-25): si el
// titular de un rol está de vacaciones, el siguiente de esta lista pasa a
// firmar/liberar en su lugar — Gerente General es el techo, sin reemplazo
// propio. Gerente de RRHH queda fuera (no se pidió reemplazo para ese rol).
const CADENA_REEMPLAZO_APROBACION: RolAprobadorEspecialCodigo[] = [
  "GERENTE_SUPPLY",
  "DISTRICT_CONTROLLER",
  "GERENTE_GENERAL",
];

// Quién debe resolver, HOY, la firma de un rol especial puntual — el
// propio titular, o quien lo reemplaza según CADENA_REEMPLAZO_APROBACION
// si está de vacaciones (y también su reemplazo, en cascada, hasta
// Gerente General). Reemplaza el viejo `aprobadorPorRol.get(f.rol)` en
// todos los puntos que deciden "¿puede este usuario firmar este rol?"
// (ver firmarOrdenCompraAction, el detalle y el listado de OC, y las
// notificaciones).
export function resolverAprobadorEfectivo(
  rol: RolAprobadorEspecialCodigo,
  aprobadores: AprobadorEspecialInfo[]
): AprobadorEspecialInfo | undefined {
  const porRol = new Map(aprobadores.map((a) => [a.rol, a]));
  const idx = CADENA_REEMPLAZO_APROBACION.indexOf(rol);
  if (idx === -1) return porRol.get(rol);

  for (let i = idx; i < CADENA_REEMPLAZO_APROBACION.length; i++) {
    const candidato = porRol.get(CADENA_REEMPLAZO_APROBACION[i]);
    if (candidato && !candidato.enVacaciones) return candidato;
  }
  // Todos los de la cadena (desde `rol` hacia arriba) están de vacaciones,
  // o sin asignar: se queda en el techo (Gerente General), sin más reemplazo.
  return porRol.get(CADENA_REEMPLAZO_APROBACION[CADENA_REEMPLAZO_APROBACION.length - 1]) ?? porRol.get(rol);
}

// Estatus que debe VER un aprobador puntual de una OC/OS con firmas
// conjuntas (pedido explícito, 2026-12-02): si la orden sigue PENDIENTE en
// general pero la firma que le toca a él (según su rol efectivo, ver
// resolverAprobadorEfectivo) ya está APROBADO, a él la orden le debe
// aparecer como Aprobada — aunque falte la firma de otro aprobador.
// Ejemplo: si una orden necesita a Carlos Gozzer y a Juan Rioja, y Carlos
// ya firmó pero Juan no, a Carlos le sale "Aprobada" y a Juan le sigue
// saliendo "Pendiente VB". Para cualquier otro usuario (sin firma propia
// en la orden), o si la orden ya no está PENDIENTE, se devuelve el
// estatus real sin cambios.
export function estadoOrdenParaUsuario(
  orden: { estado: EstadoDocumento; firmas: { rol: RolAprobadorEspecialCodigo; estado: EstadoFirma }[] },
  usuarioId: string | undefined,
  aprobadoresEspeciales: AprobadorEspecialInfo[]
): EstadoDocumento {
  if (orden.estado !== "PENDIENTE" || !usuarioId) return orden.estado;
  const firmaPropiaAprobada = orden.firmas.some(
    (f) => f.estado === "APROBADO" && resolverAprobadorEfectivo(f.rol, aprobadoresEspeciales)?.usuarioId === usuarioId
  );
  return firmaPropiaAprobada ? "APROBADO" : orden.estado;
}

// Convierte un monto a su equivalente en USD solo para ubicar en qué tramo
// de aprobación cae una OC/OS (ver rolesFirmaRequeridos) — no es un tipo de
// cambio contable, es fijo y solo para este propósito.
export function montoEnUsd(monto: number, moneda: string): number {
  return moneda === "PEN" ? monto / TIPO_CAMBIO_USD_APROBACION : monto;
}

// Roles que deben firmar una OC/OS antes de quedar aprobada, según su
// monto SIN IGV (en USD equivalente, ver montoEnUsd — pedido explícito,
// 2026-12-02: el tramo se evalúa sobre orden.subtotal, no orden.montoTotal)
// y si quien la generó es de RRHH:
// - La generó alguien del área RRHH (Usuario.area, no el centro de costo
//   de sus líneas — pedido explícito, 2026-12-02: una orden de cualquier
//   Comprador con un ítem de costo RRHH NO obliga a Pablo Díaz a firmar,
//   solo lo obliga cuando alguien de su propia área generó la orden):
//   siempre necesita al Gerente de RRHH, además de lo que corresponda por
//   monto.
// - Hasta $10,000 (inclusive): Gerente de Supply.
// - De $10,001 a $50,000: District Controller y Gerente de Supply.
// - De $50,001 en adelante: Gerente de Supply, District Controller y Gerente General.
// Pedido explícito, 2026-12-02: antes el corte de $10,000 era estricto
// (< 10000), así que una orden de exactamente $10,000 ya pedía también a
// District Controller — se corrige a "hasta $10,000 inclusive" solo con
// Gerente de Supply.
export function rolesFirmaRequeridos(montoUsd: number, creadorEsDeRrhh: boolean): RolAprobadorEspecialCodigo[] {
  const roles: RolAprobadorEspecialCodigo[] = [];
  if (creadorEsDeRrhh) roles.push("GERENTE_RRHH");
  if (montoUsd <= 10000) {
    roles.push("GERENTE_SUPPLY");
  } else if (montoUsd <= 50000) {
    roles.push("DISTRICT_CONTROLLER", "GERENTE_SUPPLY");
  } else {
    roles.push("GERENTE_SUPPLY", "DISTRICT_CONTROLLER", "GERENTE_GENERAL");
  }
  return [...new Set(roles)];
}

// Orden ESTRICTO y secuencial de firmas de una OC/OS (pedido explícito,
// 2026-12-02): Gerente de RRHH (solo si la generó alguien de su área, ver
// rolesFirmaRequeridos) → Gerente de Supply Chain (Carlos Gozzer) →
// District Controller (Juan Rioja) → Gerente General (Jorge Quijano). Cada
// rol de esta lista solo puede resolver su firma (aprobar o rechazar)
// cuando TODOS los roles anteriores que la orden sí requiera ya tienen la
// suya en APROBADO — si Carlos todavía no firma, a Juan ni le debe
// aparecer en su bandeja, y lo mismo de Juan hacia Jorge.
const ORDEN_SECUENCIAL_FIRMAS: RolAprobadorEspecialCodigo[] = [
  "GERENTE_RRHH",
  "GERENTE_SUPPLY",
  "DISTRICT_CONTROLLER",
  "GERENTE_GENERAL",
];

// Primer rol anterior (en ORDEN_SECUENCIAL_FIRMAS) que la orden SÍ requiere
// y todavía no tiene su firma en APROBADO — o null si no hay ninguno
// bloqueando (rolAResolver ya puede actuar). Un rol fuera de esta lista
// (hoy no existe otro) nunca está bloqueado.
export function rolQueDebeFirmarAntes(
  firmas: { rol: RolAprobadorEspecialCodigo; estado: string }[],
  rolAResolver: RolAprobadorEspecialCodigo
): RolAprobadorEspecialCodigo | null {
  const idx = ORDEN_SECUENCIAL_FIRMAS.indexOf(rolAResolver);
  if (idx <= 0) return null;
  for (let i = 0; i < idx; i++) {
    const rolAnterior = ORDEN_SECUENCIAL_FIRMAS[i];
    const firmaAnterior = firmas.find((f) => f.rol === rolAnterior);
    if (firmaAnterior && firmaAnterior.estado !== "APROBADO") return rolAnterior;
  }
  return null;
}

export function firmaBloqueadaPorOrdenSecuencial(
  firmas: { rol: RolAprobadorEspecialCodigo; estado: string }[],
  rolAResolver: RolAprobadorEspecialCodigo
): boolean {
  return rolQueDebeFirmarAntes(firmas, rolAResolver) !== null;
}

// Rol de más alto rango, entre los que esta orden tiene efectivamente
// APROBADO, al que le toca deshacer su firma para que una "Solicitud de
// anulación" avance — el inverso exacto de ORDEN_SECUENCIAL_FIRMAS (pedido
// explícito, 2026-12-16): Gerente General primero, luego District
// Controller, luego Gerente de Supply Chain y por último Gerente de RRHH
// si también firmó. undefined si ya no queda ninguna firma APROBADO (la
// orden volvió a BORRADOR, ver anularFirmaOrdenCompraAction).
export function rolQueDebeDeshacerAnulacion(
  firmas: { rol: RolAprobadorEspecialCodigo; estado: string }[]
): RolAprobadorEspecialCodigo | undefined {
  for (let i = ORDEN_SECUENCIAL_FIRMAS.length - 1; i >= 0; i--) {
    const rol = ORDEN_SECUENCIAL_FIRMAS[i];
    if (firmas.some((f) => f.rol === rol && f.estado === "APROBADO")) return rol;
  }
  return undefined;
}

const ROLES_ESPECIALES_VISIBILIDAD = ["GERENTE_RRHH", "GERENTE_SUPPLY", "DISTRICT_CONTROLLER", "GERENTE_GENERAL"] as const;

// Qué OC/OS puede ver este usuario: un Comprador de Supply Chain, o ADMIN,
// ve todas; un Comprador de otra área (pedido explícito, 2026-12-16: antes
// cualquier Comprador veía todas, sin importar su área) solo ve las que
// generó algún Comprador de su misma área — no todas las del sistema, ni
// solo las propias; un usuario con área asignada que NO es Comprador solo
// ve las que tengan al menos una línea de su propia área; un "aprobador
// especial puro" (resuelve GERENTE_RRHH/GERENTE_SUPPLY/DISTRICT_CONTROLLER/
// GERENTE_GENERAL sin ser Comprador/ADMIN) solo ve las que le toca firmar
// a él, y solo cuando ya es su turno — ni para consulta ve las demás.
// Centralizado acá (pedido explícito, 2026-12-03: antes solo vivía en la
// página de lista) para que la lista en pantalla y el export a Excel
// respeten exactamente el mismo límite de visibilidad.
type IncludeBase = { proveedor: true; firmas: true };
type OrdenConBase = Prisma.OrdenCompraGetPayload<{ include: IncludeBase }>;

export async function obtenerOrdenesCompraVisibles<T extends Prisma.OrdenCompraInclude>(
  usuario: { id: string; roles: RolNombre[]; email: string; area: string | null } | null,
  includeExtra?: T
): Promise<{
  ordenes: (OrdenConBase & Prisma.OrdenCompraGetPayload<{ include: T }>)[];
  esCompradorUsuario: boolean;
  aprobadoresEspeciales: AprobadorEspecialInfo[];
  esAprobadorEspecialPuro: boolean;
}> {
  const esCompradorUsuario = usuario ? esComprador(usuario) : false;
  const areaUsuario = usuario && !esCompradorUsuario ? usuario.area : null;
  const aprobadoresEspeciales = await obtenerAprobadoresEspeciales();

  const misRolesEspeciales =
    usuario && !esCompradorUsuario
      ? ROLES_ESPECIALES_VISIBILIDAD.filter((rol) => resolverAprobadorEfectivo(rol, aprobadoresEspeciales)?.usuarioId === usuario.id)
      : [];
  const esAprobadorEspecialPuro = misRolesEspeciales.length > 0;

  // Un Comprador que no es ni ADMIN ni de Supply Chain solo ve lo generado
  // por compradores de su propia área (ver comentario de la función) — se
  // resuelve aparte porque OrdenCompra.creadoPorId no tiene relación
  // Prisma declarada (mismo patrón que el resto de ids sin FK en este
  // módulo).
  const esCompradorAcotadoASuArea = esCompradorUsuario && !puedeCrearOrdenDirecta(usuario!);
  const idsCreadoresDeSuArea =
    esCompradorAcotadoASuArea && usuario?.area ? await idsUsuariosDeArea(usuario.area as AreaEmpresaCodigo) : null;

  const ordenesCandidatas = (await prisma.ordenCompra.findMany({
    where: {
      AND: [
        areaUsuario && !esAprobadorEspecialPuro ? { items: { some: { centroCosto: areaUsuario as AreaEmpresa } } } : {},
        idsCreadoresDeSuArea ? { creadoPorId: { in: idsCreadoresDeSuArea } } : {},
        esCompradorUsuario ? {} : { NOT: { estado: "BORRADOR", firmas: { none: {} } } },
      ],
    },
    include: { proveedor: true, firmas: true, ...includeExtra },
    orderBy: { createdAt: "desc" },
  })) as (OrdenConBase & Prisma.OrdenCompraGetPayload<{ include: T }>)[];

  const ordenes = esAprobadorEspecialPuro
    ? ordenesCandidatas.filter((orden) =>
        misRolesEspeciales.some(
          (rol) => orden.firmas.some((f) => f.rol === rol) && !firmaBloqueadaPorOrdenSecuencial(orden.firmas, rol)
        )
      )
    : ordenesCandidatas;

  return { ordenes, esCompradorUsuario, aprobadoresEspeciales, esAprobadorEspecialPuro };
}
