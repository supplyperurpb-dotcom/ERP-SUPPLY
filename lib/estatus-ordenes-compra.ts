import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { rangoFechaIngreso } from "@/lib/utils";
import { convertirAUsd, type MonedaCodigo } from "@/lib/constants/moneda";

type Db = PrismaClient | Prisma.TransactionClient;

// =========================================================================
// Estatus Órdenes de Compra — lib/estatus-ordenes-compra.ts
//
// Espejo de lib/estatus-solpeds.ts: vista de consulta (solo lectura, no
// cambia ningún proceso existente), pero partiendo de OrdenCompraItem en
// vez de SolicitudPedidoItem -- una fila por cada línea de OC/OS, mapeando
// su origen (la Solped de la que salió, si tiene una -- null para una OC
// Directa, nunca inventado) y su atención (recepción en almacén o
// conformidad de servicio), reusando exactamente la misma lógica de
// atención ya escrita/validada en lib/estatus-solpeds.ts.
// =========================================================================

export type EstadoAtencionOC = "NO_APLICA" | "PENDIENTE_ATENCION" | "PARCIALMENTE_ATENDIDO" | "ATENDIDO";
export type EstadoGeneralOC =
  | "BORRADOR"
  | "PENDIENTE_APROBACION"
  | "RECHAZADO"
  | "ANULADO"
  | "CERRADO"
  | "PENDIENTE_ATENCION"
  | "PARCIALMENTE_ATENDIDO"
  | "ATENDIDO";

export type FirmaOC = {
  rol: string;
  estado: string;
  usuarioNombre: string | null;
  fecha: Date | null;
};

export type RecepcionOC = {
  numero: string;
  fecha: Date;
  cantidad: number;
};

export type FilaEstatusOC = {
  id: string; // OrdenCompraItem.id
  ordenCompraId: string;
  ocNumero: string;
  ocCategoria: "COMPRA" | "SERVICIO";
  ocEstado: string;
  ocFecha: Date;
  ocMoneda: string;
  proveedorNombre: string;
  usuarioGeneroNombre: string | null;
  usuarioAproboNombre: string | null;
  fechaAprobacion: Date | null;
  comentarioRechazo: string | null;
  firmas: FirmaOC[];
  sustentos: { id: string; nombreArchivo: string }[];

  codigo: string;
  descripcion: string;
  unidadMedida: string;
  centroCosto: string;
  campo: string | null;
  cerrado: boolean;
  motivoCierre: string | null;

  /** Origen (null si es una OC Directa, sin Solped detrás -- nunca inventado). */
  solpedId: string | null;
  solpedNumero: string | null;
  fechaSolicitud: Date | null;
  usuarioSolicitanteNombre: string | null;
  cantidadSolicitadaOriginal: number | null;

  cantidad: number;
  precioUnitario: number;
  precioUnitarioUsd: number;
  subtotalUsd: number;

  cantidadAtendida: number;
  cantidadPendienteAtencion: number;
  fechaPrimeraAtencion: Date | null;
  fechaUltimaAtencion: Date | null;
  estadoAtencion: EstadoAtencionOC;
  valorizadoAtendidoUsd: number;
  valorizadoPendienteUsd: number;

  estadoGeneral: EstadoGeneralOC;

  recepciones: RecepcionOC[];
};

export type ResumenEstatusOC = {
  totalItems: number;
  subtotalUsd: number;
  valorizadoAtendidoUsd: number;
  valorizadoPendienteUsd: number;
};

export type FiltrosEstatusOC = {
  fechaDesde?: string;
  fechaHasta?: string;
  tipo?: "COMPRA" | "SERVICIO";
  /** Búsqueda general por coincidencia: N° de OC/OS, N° de SOLPED de origen, código o nombre del producto -- un solo campo. */
  busqueda?: string;
};

export async function obtenerEstatusOrdenesCompra(
  filtros: FiltrosEstatusOC,
  db: Db = prisma
): Promise<{ filas: FilaEstatusOC[]; resumen: ResumenEstatusOC }> {
  const rango = rangoFechaIngreso(filtros.fechaDesde, filtros.fechaHasta);

  const where: Prisma.OrdenCompraWhereInput = {
    ...(rango ? { fecha: rango } : {}),
    ...(filtros.tipo ? { categoria: filtros.tipo } : {}),
  };

  const ordenes = await db.ordenCompra.findMany({
    where,
    include: {
      proveedor: true,
      firmas: true,
      sustentos: true,
      items: {
        include: {
          sku: true,
          solicitudPedidoItem: { include: { solicitudPedido: true } },
          ingresosAlmacenItem: { include: { ingresoAlmacen: true } },
          itemsRegistroAvance: { include: { registroAvance: true, avances: true } },
        },
      },
    },
    orderBy: { fecha: "desc" },
  });

  // Ningún *Id de usuario tiene relación Prisma declarada -- se resuelven
  // todos de una sola vez en batch, mismo criterio que lib/estatus-solpeds.ts.
  const idsUsuarios = new Set<string>();
  for (const orden of ordenes) {
    if (orden.creadoPorId) idsUsuarios.add(orden.creadoPorId);
    if (orden.aprobadoPorId) idsUsuarios.add(orden.aprobadoPorId);
    for (const firma of orden.firmas) {
      if (firma.usuarioId) idsUsuarios.add(firma.usuarioId);
    }
    for (const item of orden.items) {
      const solpedCreadoPorId = item.solicitudPedidoItem?.solicitudPedido.creadoPorId;
      if (solpedCreadoPorId) idsUsuarios.add(solpedCreadoPorId);
    }
  }
  const usuarios = idsUsuarios.size > 0 ? await db.usuario.findMany({ where: { id: { in: [...idsUsuarios] } } }) : [];
  const nombrePorId = new Map(usuarios.map((u) => [u.id, `${u.nombres} ${u.apellidos}`]));
  function nombreDe(id: string | null | undefined): string | null {
    return id ? (nombrePorId.get(id) ?? null) : null;
  }

  const filas: FilaEstatusOC[] = [];

  for (const orden of ordenes) {
    const activa = orden.estado !== "RECHAZADO" && orden.estado !== "ANULADO";
    const esServicio = orden.categoria === "SERVICIO";
    const firmas: FirmaOC[] = orden.firmas.map((f) => ({
      rol: f.rol,
      estado: f.estado,
      usuarioNombre: nombreDe(f.usuarioId),
      fecha: f.fecha,
    }));
    const sustentos = orden.sustentos.map((s) => ({ id: s.id, nombreArchivo: s.nombreArchivo }));

    for (const item of orden.items) {
      const cantidad = Number(item.cantidad);
      const precioUnitario = Number(item.precioUnitario);
      const precioUnitarioUsd = convertirAUsd(precioUnitario, orden.moneda as MonedaCodigo);
      const subtotalUsd = cantidad * precioUnitarioUsd;

      let cantidadAtendida = 0;
      const recepciones: RecepcionOC[] = [];

      if (esServicio) {
        for (const iga of item.itemsRegistroAvance) {
          if (iga.estadoVB !== "APROBADO") continue;
          for (const avance of iga.avances) {
            const cantidadAvance = Number(avance.cantidad);
            cantidadAtendida += cantidadAvance;
            recepciones.push({
              numero: `Registro de Avance ${iga.registroAvance.numero}`,
              fecha: avance.createdAt,
              cantidad: cantidadAvance,
            });
          }
        }
      } else {
        for (const ing of item.ingresosAlmacenItem) {
          const cantidadIngreso = Number(ing.cantidad);
          cantidadAtendida += cantidadIngreso;
          recepciones.push({ numero: ing.ingresoAlmacen.numero, fecha: ing.ingresoAlmacen.fecha, cantidad: cantidadIngreso });
        }
      }

      const cantidadPendienteAtencion = activa && !item.cerrado ? Math.max(cantidad - cantidadAtendida, 0) : 0;
      const fechas = recepciones.map((r) => r.fecha);
      const fechaPrimeraAtencion = fechas.length ? new Date(Math.min(...fechas.map((f) => f.getTime()))) : null;
      const fechaUltimaAtencion = fechas.length ? new Date(Math.max(...fechas.map((f) => f.getTime()))) : null;

      let estadoAtencion: EstadoAtencionOC;
      if (!activa) estadoAtencion = "NO_APLICA";
      else if (cantidadAtendida <= 0.001) estadoAtencion = "PENDIENTE_ATENCION";
      else estadoAtencion = cantidadPendienteAtencion > 0.001 ? "PARCIALMENTE_ATENDIDO" : "ATENDIDO";

      let estadoGeneral: EstadoGeneralOC;
      if (orden.estado === "ANULADO") estadoGeneral = "ANULADO";
      else if (orden.estado === "RECHAZADO") estadoGeneral = "RECHAZADO";
      else if (orden.estado === "BORRADOR") estadoGeneral = "BORRADOR";
      else if (orden.estado === "PENDIENTE") estadoGeneral = "PENDIENTE_APROBACION";
      else if (item.cerrado && cantidadAtendida < cantidad) estadoGeneral = "CERRADO";
      else if (estadoAtencion === "PENDIENTE_ATENCION") estadoGeneral = "PENDIENTE_ATENCION";
      else if (estadoAtencion === "PARCIALMENTE_ATENDIDO") estadoGeneral = "PARCIALMENTE_ATENDIDO";
      else estadoGeneral = "ATENDIDO";

      const solped = item.solicitudPedidoItem?.solicitudPedido ?? null;
      const descripcion = item.descripcion || item.sku.descripcion;

      // Búsqueda general por coincidencia (un solo campo, mismo criterio
      // que lib/estatus-solpeds.ts): N° de OC/OS, N° de SOLPED de origen,
      // código o descripción del producto.
      if (filtros.busqueda) {
        const q = filtros.busqueda.toLowerCase();
        const coincide =
          orden.numero.toLowerCase().includes(q) ||
          (solped ? solped.numero.toLowerCase().includes(q) : false) ||
          item.sku.codigo.toLowerCase().includes(q) ||
          descripcion.toLowerCase().includes(q);
        if (!coincide) continue;
      }

      filas.push({
        id: item.id,
        ordenCompraId: orden.id,
        ocNumero: orden.numero,
        ocCategoria: esServicio ? "SERVICIO" : "COMPRA",
        ocEstado: orden.estado,
        ocFecha: orden.fecha,
        ocMoneda: orden.moneda,
        proveedorNombre: orden.proveedor.razonSocial,
        usuarioGeneroNombre: nombreDe(orden.creadoPorId),
        usuarioAproboNombre: nombreDe(orden.aprobadoPorId),
        fechaAprobacion: orden.fechaAprobacion,
        comentarioRechazo: orden.comentarioRechazo,
        firmas,
        sustentos,

        codigo: item.sku.codigo,
        descripcion,
        unidadMedida: item.unidadMedida ?? item.sku.unidadMedida,
        centroCosto: item.centroCosto,
        campo: item.campo,
        cerrado: item.cerrado,
        motivoCierre: item.motivoCierre,

        solpedId: solped?.id ?? null,
        solpedNumero: solped?.numero ?? null,
        fechaSolicitud: solped?.fecha ?? null,
        usuarioSolicitanteNombre: solped ? nombreDe(solped.creadoPorId) : null,
        cantidadSolicitadaOriginal: item.solicitudPedidoItem ? Number(item.solicitudPedidoItem.cantidad) : null,

        cantidad,
        precioUnitario,
        precioUnitarioUsd,
        subtotalUsd,

        cantidadAtendida,
        cantidadPendienteAtencion,
        fechaPrimeraAtencion,
        fechaUltimaAtencion,
        estadoAtencion,
        valorizadoAtendidoUsd: cantidadAtendida * precioUnitarioUsd,
        valorizadoPendienteUsd: cantidadPendienteAtencion * precioUnitarioUsd,

        estadoGeneral,

        recepciones,
      });
    }
  }

  const resumen: ResumenEstatusOC = {
    totalItems: filas.length,
    subtotalUsd: filas.reduce((acc, f) => acc + f.subtotalUsd, 0),
    valorizadoAtendidoUsd: filas.reduce((acc, f) => acc + f.valorizadoAtendidoUsd, 0),
    valorizadoPendienteUsd: filas.reduce((acc, f) => acc + f.valorizadoPendienteUsd, 0),
  };

  return { filas, resumen };
}

export const ESTADO_ATENCION_OC_LABEL: Record<EstadoAtencionOC, string> = {
  NO_APLICA: "No aplica",
  PENDIENTE_ATENCION: "Pendiente de atención",
  PARCIALMENTE_ATENDIDO: "Parcialmente atendido",
  ATENDIDO: "Atendido",
};

export const ESTADO_GENERAL_OC_LABEL: Record<EstadoGeneralOC, string> = {
  BORRADOR: "Borrador",
  PENDIENTE_APROBACION: "Pendiente de aprobación",
  RECHAZADO: "Rechazado",
  ANULADO: "Anulado",
  CERRADO: "Cerrado",
  PENDIENTE_ATENCION: "Pendiente de atención",
  PARCIALMENTE_ATENDIDO: "Parcialmente atendido",
  ATENDIDO: "Atendido",
};

export const ESTADO_GENERAL_OC_VARIANT: Record<EstadoGeneralOC, "success" | "destructive" | "secondary" | "warning" | "info"> = {
  BORRADOR: "secondary",
  PENDIENTE_APROBACION: "secondary",
  RECHAZADO: "destructive",
  ANULADO: "destructive",
  CERRADO: "secondary",
  PENDIENTE_ATENCION: "warning",
  PARCIALMENTE_ATENDIDO: "info",
  ATENDIDO: "success",
};
