import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { rangoFechaIngreso } from "@/lib/utils";
import { convertirAUsd, type MonedaCodigo } from "@/lib/constants/moneda";

type Db = PrismaClient | Prisma.TransactionClient;

// =========================================================================
// Estatus Solpeds — lib/estatus-solpeds.ts
//
// Vista de consulta (solo lectura, no cambia ningún proceso existente) que
// consolida, por cada ítem de Solicitud de Pedido, su recorrido completo:
// aprobación -> Orden(es) de Compra/Servicio -> atención (recepción en
// almacén o conformidad de servicio) -> valorización. Recorre la MISMA
// cadena de relaciones que lib/trazabilidad.ts (SolicitudPedido ->
// SolicitudPedidoItem -> OrdenCompraItem[] -> IngresoAlmacenItem[] /
// ItemRegistroAvance[].avances[]), pero sin su prefiltro "solo ya
// aprobado" (acá entran también pendientes, rechazados y anulados) y con
// usuarios/precios resueltos.
//
// Limitaciones reales del modelo de datos (nada inventado, documentado
// también en el plan de este submódulo):
// 1) La aprobación de un ítem es binaria (toda la cantidad o nada) -- no
//    existe aprobación parcial por cantidad en ningún lugar del sistema,
//    así que el estado "Aprobado parcialmente" nunca se produce.
// 2) No hay aprobador/fecha de aprobación por ítem, solo a nivel de todo
//    el documento (SolicitudPedido.aprobadoPorId/fechaAprobacion) -- se
//    repite igual para todos los ítems de esa misma solicitud.
// 3) Una OC con varios firmantes requeridos (OrdenCompraFirma) solo guarda
//    en OrdenCompra.aprobadoPorId/fechaAprobacion al ÚLTIMO que firmó; la
//    lista completa de firmantes va en `ordenes[].firmas`.
// 4) Un ítem con más de una OC activa no tiene un solo "N° de OC"/
//    proveedor/etc -- esas columnas muestran "Varias (N)" en vez de
//    inventar cuál mostrar; el desglose completo va en `ordenes[]`.
// 5) No existe "fecha de primera/última atención": se deriva como
//    mínimo/máximo de las fechas de las recepciones/avances ligados.
// 6) Los montos se consolidan en USD con el mismo conversor de tasa fija
//    que ya usa el costeo de stock (convertirAUsd) -- conversión de
//    reporte, no contable.
// =========================================================================

export type EstadoAprobacionSolped = "PENDIENTE" | "APROBADO" | "RECHAZADO" | "ANULADO";
export type EstadoCompraSolped = "NO_APLICA" | "PENDIENTE_OC" | "PARCIALMENTE_COMPRADO" | "COMPRADO" | "CERRADO";
export type EstadoAtencionSolped = "NO_APLICA" | "PENDIENTE_ATENCION" | "PARCIALMENTE_ATENDIDO" | "ATENDIDO";
export type EstadoGeneralSolped =
  | "PENDIENTE_APROBACION"
  | "RECHAZADO"
  | "PENDIENTE_OC"
  | "PARCIALMENTE_COMPRADO"
  | "COMPRADO"
  | "PARCIALMENTE_ATENDIDO"
  | "ATENDIDO"
  | "CERRADO"
  | "ANULADO";

export type FirmaOcEstatus = {
  rol: string;
  estado: string;
  usuarioNombre: string | null;
  fecha: Date | null;
};

export type RecepcionEstatus = {
  numero: string;
  fecha: Date;
  cantidad: number;
};

export type OrdenEstatus = {
  ordenCompraItemId: string;
  ordenCompraId: string;
  ocNumero: string;
  ocCategoria: "COMPRA" | "SERVICIO";
  ocEstado: string;
  ocFecha: Date;
  ocMoneda: string;
  proveedorNombre: string;
  creadoPorNombre: string | null;
  aprobadoPorNombre: string | null;
  fechaAprobacion: Date | null;
  comentarioRechazo: string | null;
  cantidad: number;
  precioUnitario: number;
  precioUnitarioUsd: number;
  subtotalUsd: number;
  cerrado: boolean;
  /** No RECHAZADO/ANULADO -- participa en la matemática consolidada de la fila. */
  activa: boolean;
  firmas: FirmaOcEstatus[];
  recepciones: RecepcionEstatus[];
  sustentos: { id: string; nombreArchivo: string }[];
};

export type FilaEstatusSolped = {
  id: string; // SolicitudPedidoItem.id
  solpedId: string;
  solpedNumero: string;
  fechaCreacion: Date;
  tipo: "COMPRA" | "SERVICIO";
  areaDetalle: string;
  usuarioGeneradorNombre: string | null;
  codigo: string;
  descripcion: string;
  unidadMedida: string;
  centroCosto: string;
  campo: string | null;

  cantidadSolicitada: number;
  cantidadAprobada: number;
  cantidadRechazada: number;
  estadoAprobacion: EstadoAprobacionSolped;
  usuarioAprobadorNombre: string | null;
  fechaAprobacion: Date | null;
  comentarioRechazo: string | null;

  cantidadSinOC: number;
  cantidadOrdenada: number;
  /** null = ninguna OC activa; "OC-xxx" = exactamente una; "Varias (N)" = más de una (ver `ordenes`). */
  numeroOC: string | null;
  proveedorNombre: string | null;
  fechaGeneracionOC: Date | null;
  usuarioGeneroOCNombre: string | null;
  usuarioAproboOCNombre: string | null;
  fechaAprobacionOC: Date | null;
  estadoCompra: EstadoCompraSolped;

  cantidadAtendida: number;
  cantidadPendienteAtencion: number;
  fechaPrimeraAtencion: Date | null;
  fechaUltimaAtencion: Date | null;
  estadoAtencion: EstadoAtencionSolped;

  precioReferencialSolped: number | null;
  valorizadoSolicitado: number | null;
  /** Promedio ponderado entre todas las OC activas (ya en USD) -- null si no hay ninguna. */
  precioUnitarioOcEfectivo: number | null;
  valorizadoCompradoUsd: number;
  valorizadoPendienteCompra: number | null;

  estadoGeneral: EstadoGeneralSolped;
  cerrado: boolean;
  motivoCierre: string | null;

  /** TODAS las OC vinculadas (incluidas rechazadas/anuladas), para el panel de detalle y el Excel. */
  ordenes: OrdenEstatus[];
};

export type ResumenEstatusSolpeds = {
  totalItems: number;
  cantidadSolicitada: number;
  valorizadoSolicitado: number;
  valorizadoCompradoUsd: number;
  valorizadoPendienteCompra: number;
};

export type FiltrosEstatusSolpeds = {
  fechaDesde?: string;
  fechaHasta?: string;
  numeroSolped?: string;
  tipo?: "COMPRA" | "SERVICIO";
  areaDetalle?: string;
  solicitante?: string;
  estadoAprobacion?: EstadoAprobacionSolped;
  estadoCompra?: EstadoCompraSolped;
  estadoAtencion?: EstadoAtencionSolped;
  producto?: string;
  numeroOC?: string;
  proveedor?: string;
  /** Búsqueda general: código, descripción o N° de SOLPED. */
  busqueda?: string;
};

export async function obtenerEstatusSolpeds(
  filtros: FiltrosEstatusSolpeds,
  db: Db = prisma
): Promise<{ filas: FilaEstatusSolped[]; resumen: ResumenEstatusSolpeds }> {
  const rango = rangoFechaIngreso(filtros.fechaDesde, filtros.fechaHasta);

  const solicitudWhere: Prisma.SolicitudPedidoWhereInput = {
    ...(rango ? { fecha: rango } : {}),
    ...(filtros.numeroSolped ? { numero: { contains: filtros.numeroSolped, mode: "insensitive" } } : {}),
    ...(filtros.tipo ? { categoria: filtros.tipo } : {}),
    ...(filtros.areaDetalle ? { areaDetalle: filtros.areaDetalle } : {}),
  };

  const itemWhere: Prisma.SolicitudPedidoItemWhereInput = filtros.producto
    ? {
        OR: [
          { sku: { codigo: { contains: filtros.producto, mode: "insensitive" } } },
          { sku: { descripcion: { contains: filtros.producto, mode: "insensitive" } } },
          { descripcion: { contains: filtros.producto, mode: "insensitive" } },
        ],
      }
    : {};

  const solicitudes = await db.solicitudPedido.findMany({
    where: solicitudWhere,
    include: {
      items: {
        where: itemWhere,
        include: {
          sku: true,
          ordenCompraItems: {
            include: {
              ordenCompra: { include: { proveedor: true, firmas: true, sustentos: true } },
              ingresosAlmacenItem: { include: { ingresoAlmacen: true } },
              itemsRegistroAvance: { include: { registroAvance: true, avances: true } },
            },
          },
        },
      },
    },
    orderBy: { fecha: "desc" },
  });

  // Ningún *Id de usuario tiene relación Prisma declarada en el schema (son
  // String sueltos) -- se resuelven todos de una sola vez en un batch, en
  // vez de un findUnique por cada uno.
  const idsUsuarios = new Set<string>();
  for (const s of solicitudes) {
    if (s.creadoPorId) idsUsuarios.add(s.creadoPorId);
    if (s.aprobadoPorId) idsUsuarios.add(s.aprobadoPorId);
    for (const item of s.items) {
      for (const oci of item.ordenCompraItems) {
        if (oci.ordenCompra.creadoPorId) idsUsuarios.add(oci.ordenCompra.creadoPorId);
        if (oci.ordenCompra.aprobadoPorId) idsUsuarios.add(oci.ordenCompra.aprobadoPorId);
        for (const firma of oci.ordenCompra.firmas) {
          if (firma.usuarioId) idsUsuarios.add(firma.usuarioId);
        }
      }
    }
  }
  const usuarios = idsUsuarios.size > 0 ? await db.usuario.findMany({ where: { id: { in: [...idsUsuarios] } } }) : [];
  const nombrePorId = new Map(usuarios.map((u) => [u.id, `${u.nombres} ${u.apellidos}`]));
  function nombreDe(id: string | null): string | null {
    return id ? (nombrePorId.get(id) ?? null) : null;
  }

  const filas: FilaEstatusSolped[] = [];

  for (const solicitud of solicitudes) {
    for (const item of solicitud.items) {
      const cantidadSolicitada = Number(item.cantidad);
      const cantidadAprobada = item.estado === "APROBADO" ? cantidadSolicitada : 0;
      const cantidadRechazada = item.estado === "RECHAZADO" ? cantidadSolicitada : 0;

      const ordenesTodas: OrdenEstatus[] = [];
      let cantidadOrdenada = 0;
      let cantidadAtendida = 0;
      let cantidadPendienteAtencion = 0;
      let valorizadoCompradoUsd = 0;
      const fechasAtencion: Date[] = [];

      for (const oci of item.ordenCompraItems) {
        const orden = oci.ordenCompra;
        const activa = orden.estado !== "RECHAZADO" && orden.estado !== "ANULADO";
        const cantidadOci = Number(oci.cantidad);
        const esServicio = orden.categoria === "SERVICIO";
        let atendidaOci = 0;
        const recepciones: RecepcionEstatus[] = [];

        if (esServicio) {
          for (const iga of oci.itemsRegistroAvance) {
            if (iga.estadoVB !== "APROBADO") continue;
            for (const avance of iga.avances) {
              const cantidadAvance = Number(avance.cantidad);
              atendidaOci += cantidadAvance;
              recepciones.push({
                numero: `Registro de Avance ${iga.registroAvance.numero}`,
                fecha: avance.createdAt,
                cantidad: cantidadAvance,
              });
            }
          }
        } else {
          for (const ing of oci.ingresosAlmacenItem) {
            const cantidadIngreso = Number(ing.cantidad);
            atendidaOci += cantidadIngreso;
            recepciones.push({ numero: ing.ingresoAlmacen.numero, fecha: ing.ingresoAlmacen.fecha, cantidad: cantidadIngreso });
          }
        }

        const precioUnitario = Number(oci.precioUnitario);
        const precioUnitarioUsd = convertirAUsd(precioUnitario, orden.moneda as MonedaCodigo);
        const subtotalUsd = cantidadOci * precioUnitarioUsd;

        if (activa) {
          cantidadOrdenada += cantidadOci;
          cantidadAtendida += atendidaOci;
          cantidadPendienteAtencion += oci.cerrado ? 0 : Math.max(cantidadOci - atendidaOci, 0);
          valorizadoCompradoUsd += subtotalUsd;
          for (const r of recepciones) fechasAtencion.push(r.fecha);
        }

        ordenesTodas.push({
          ordenCompraItemId: oci.id,
          ordenCompraId: oci.ordenCompraId,
          ocNumero: orden.numero,
          ocCategoria: esServicio ? "SERVICIO" : "COMPRA",
          ocEstado: orden.estado,
          ocFecha: orden.fecha,
          ocMoneda: orden.moneda,
          proveedorNombre: orden.proveedor.razonSocial,
          creadoPorNombre: nombreDe(orden.creadoPorId),
          aprobadoPorNombre: nombreDe(orden.aprobadoPorId),
          fechaAprobacion: orden.fechaAprobacion,
          comentarioRechazo: orden.comentarioRechazo,
          cantidad: cantidadOci,
          precioUnitario,
          precioUnitarioUsd,
          subtotalUsd,
          cerrado: oci.cerrado,
          activa,
          firmas: orden.firmas.map((f) => ({
            rol: f.rol,
            estado: f.estado,
            usuarioNombre: nombreDe(f.usuarioId),
            fecha: f.fecha,
          })),
          recepciones,
          sustentos: orden.sustentos.map((s) => ({ id: s.id, nombreArchivo: s.nombreArchivo })),
        });
      }

      const ordenesActivas = ordenesTodas.filter((o) => o.activa);
      const cantidadSinOC = item.cerrado ? 0 : Math.max(cantidadAprobada - cantidadOrdenada, 0);

      let numeroOC: string | null = null;
      let proveedorNombre: string | null = null;
      let fechaGeneracionOC: Date | null = null;
      let usuarioGeneroOCNombre: string | null = null;
      let usuarioAproboOCNombre: string | null = null;
      let fechaAprobacionOC: Date | null = null;
      if (ordenesActivas.length === 1) {
        const o = ordenesActivas[0];
        numeroOC = o.ocNumero;
        proveedorNombre = o.proveedorNombre;
        fechaGeneracionOC = o.ocFecha;
        usuarioGeneroOCNombre = o.creadoPorNombre;
        usuarioAproboOCNombre = o.aprobadoPorNombre;
        fechaAprobacionOC = o.fechaAprobacion;
      } else if (ordenesActivas.length > 1) {
        numeroOC = `Varias (${ordenesActivas.length})`;
      }

      const estadoAprobacion: EstadoAprobacionSolped = solicitud.estado === "ANULADO" ? "ANULADO" : item.estado;

      let estadoCompra: EstadoCompraSolped;
      if (cantidadAprobada === 0) estadoCompra = "NO_APLICA";
      else if (item.cerrado && cantidadOrdenada === 0) estadoCompra = "CERRADO";
      else if (cantidadSinOC > 0.001) estadoCompra = cantidadOrdenada > 0 ? "PARCIALMENTE_COMPRADO" : "PENDIENTE_OC";
      else estadoCompra = cantidadOrdenada > 0 ? "COMPRADO" : "CERRADO";

      let estadoAtencion: EstadoAtencionSolped;
      if (cantidadOrdenada === 0) estadoAtencion = "NO_APLICA";
      else if (cantidadAtendida <= 0.001) estadoAtencion = "PENDIENTE_ATENCION";
      else estadoAtencion = cantidadPendienteAtencion > 0.001 ? "PARCIALMENTE_ATENDIDO" : "ATENDIDO";

      let estadoGeneral: EstadoGeneralSolped;
      if (estadoAprobacion === "ANULADO") estadoGeneral = "ANULADO";
      else if (estadoAprobacion === "RECHAZADO") estadoGeneral = "RECHAZADO";
      else if (estadoAprobacion === "PENDIENTE") estadoGeneral = "PENDIENTE_APROBACION";
      else if (estadoCompra === "PENDIENTE_OC") estadoGeneral = "PENDIENTE_OC";
      else if (estadoCompra === "PARCIALMENTE_COMPRADO") estadoGeneral = "PARCIALMENTE_COMPRADO";
      else if (estadoCompra === "CERRADO") estadoGeneral = "CERRADO";
      else if (estadoAtencion === "PENDIENTE_ATENCION") estadoGeneral = "COMPRADO";
      else if (estadoAtencion === "PARCIALMENTE_ATENDIDO") estadoGeneral = "PARCIALMENTE_ATENDIDO";
      else estadoGeneral = "ATENDIDO";

      const precioReferencialSolped = item.precioReferencial !== null ? Number(item.precioReferencial) : null;
      const valorizadoSolicitado = item.valorizadoReferencial !== null ? Number(item.valorizadoReferencial) : null;
      const precioUnitarioOcEfectivo = cantidadOrdenada > 0 ? valorizadoCompradoUsd / cantidadOrdenada : null;
      const valorizadoPendienteCompra = precioReferencialSolped !== null ? cantidadSinOC * precioReferencialSolped : null;

      const usuarioGeneradorNombre = nombreDe(solicitud.creadoPorId);

      // Filtros que dependen de datos ya resueltos/calculados en esta
      // fila (estados derivados, nombres de usuario, lista de OC) -- se
      // evalúan acá, igual criterio que el filtro por OC/proveedor en
      // lib/trazabilidad.ts.
      if (filtros.estadoAprobacion && estadoAprobacion !== filtros.estadoAprobacion) continue;
      if (filtros.estadoCompra && estadoCompra !== filtros.estadoCompra) continue;
      if (filtros.estadoAtencion && estadoAtencion !== filtros.estadoAtencion) continue;
      if (filtros.numeroOC && !ordenesTodas.some((o) => o.ocNumero.toLowerCase().includes(filtros.numeroOC!.toLowerCase()))) {
        continue;
      }
      if (
        filtros.proveedor &&
        !ordenesTodas.some((o) => o.proveedorNombre.toLowerCase().includes(filtros.proveedor!.toLowerCase()))
      ) {
        continue;
      }
      if (filtros.solicitante && !(usuarioGeneradorNombre ?? "").toLowerCase().includes(filtros.solicitante.toLowerCase())) {
        continue;
      }
      if (filtros.busqueda) {
        const q = filtros.busqueda.toLowerCase();
        const descripcion = item.descripcion || item.sku.descripcion;
        const coincide =
          item.sku.codigo.toLowerCase().includes(q) ||
          descripcion.toLowerCase().includes(q) ||
          solicitud.numero.toLowerCase().includes(q);
        if (!coincide) continue;
      }

      filas.push({
        id: item.id,
        solpedId: solicitud.id,
        solpedNumero: solicitud.numero,
        fechaCreacion: solicitud.fecha,
        tipo: solicitud.categoria,
        areaDetalle: solicitud.areaDetalle,
        usuarioGeneradorNombre,
        codigo: item.sku.codigo,
        descripcion: item.descripcion || item.sku.descripcion,
        unidadMedida: item.unidadMedida,
        centroCosto: item.centroCosto,
        campo: item.campo,

        cantidadSolicitada,
        cantidadAprobada,
        cantidadRechazada,
        estadoAprobacion,
        usuarioAprobadorNombre: nombreDe(solicitud.aprobadoPorId),
        fechaAprobacion: solicitud.fechaAprobacion,
        comentarioRechazo: solicitud.comentarioRechazo,

        cantidadSinOC,
        cantidadOrdenada,
        numeroOC,
        proveedorNombre,
        fechaGeneracionOC,
        usuarioGeneroOCNombre,
        usuarioAproboOCNombre,
        fechaAprobacionOC,
        estadoCompra,

        cantidadAtendida,
        cantidadPendienteAtencion,
        fechaPrimeraAtencion: fechasAtencion.length ? new Date(Math.min(...fechasAtencion.map((f) => f.getTime()))) : null,
        fechaUltimaAtencion: fechasAtencion.length ? new Date(Math.max(...fechasAtencion.map((f) => f.getTime()))) : null,
        estadoAtencion,

        precioReferencialSolped,
        valorizadoSolicitado,
        precioUnitarioOcEfectivo,
        valorizadoCompradoUsd,
        valorizadoPendienteCompra,

        estadoGeneral,
        cerrado: item.cerrado,
        motivoCierre: item.motivoCierre,

        ordenes: ordenesTodas,
      });
    }
  }

  const resumen: ResumenEstatusSolpeds = {
    totalItems: filas.length,
    cantidadSolicitada: filas.reduce((acc, f) => acc + f.cantidadSolicitada, 0),
    valorizadoSolicitado: filas.reduce((acc, f) => acc + (f.valorizadoSolicitado ?? 0), 0),
    valorizadoCompradoUsd: filas.reduce((acc, f) => acc + f.valorizadoCompradoUsd, 0),
    valorizadoPendienteCompra: filas.reduce((acc, f) => acc + (f.valorizadoPendienteCompra ?? 0), 0),
  };

  return { filas, resumen };
}

export const ESTADO_APROBACION_LABEL: Record<EstadoAprobacionSolped, string> = {
  PENDIENTE: "Pendiente de aprobación",
  APROBADO: "Aprobado",
  RECHAZADO: "Rechazado",
  ANULADO: "Anulado",
};

export const ESTADO_COMPRA_LABEL: Record<EstadoCompraSolped, string> = {
  NO_APLICA: "No aplica",
  PENDIENTE_OC: "Pendiente de OC",
  PARCIALMENTE_COMPRADO: "Parcialmente comprado",
  COMPRADO: "Comprado",
  CERRADO: "Cerrado",
};

export const ESTADO_ATENCION_SOLPED_LABEL: Record<EstadoAtencionSolped, string> = {
  NO_APLICA: "No aplica",
  PENDIENTE_ATENCION: "Pendiente de atención",
  PARCIALMENTE_ATENDIDO: "Parcialmente atendido",
  ATENDIDO: "Atendido",
};

export const ESTADO_GENERAL_LABEL: Record<EstadoGeneralSolped, string> = {
  PENDIENTE_APROBACION: "Pendiente de aprobación",
  RECHAZADO: "Rechazado",
  PENDIENTE_OC: "Pendiente de OC",
  PARCIALMENTE_COMPRADO: "Parcialmente comprado",
  COMPRADO: "Comprado",
  PARCIALMENTE_ATENDIDO: "Parcialmente atendido",
  ATENDIDO: "Atendido",
  CERRADO: "Cerrado",
  ANULADO: "Anulado/Cancelado",
};

export const ESTADO_GENERAL_VARIANT: Record<EstadoGeneralSolped, "success" | "destructive" | "secondary" | "warning" | "info"> = {
  PENDIENTE_APROBACION: "secondary",
  RECHAZADO: "destructive",
  PENDIENTE_OC: "warning",
  PARCIALMENTE_COMPRADO: "info",
  COMPRADO: "info",
  PARCIALMENTE_ATENDIDO: "warning",
  ATENDIDO: "success",
  CERRADO: "secondary",
  ANULADO: "destructive",
};
