import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import {
  obtenerEstatusSolpeds,
  ESTADO_APROBACION_LABEL,
  ESTADO_ATENCION_SOLPED_LABEL,
  ESTADO_COMPRA_LABEL,
  ESTADO_GENERAL_LABEL,
  type EstadoAprobacionSolped,
  type EstadoAtencionSolped,
  type EstadoCompraSolped,
} from "@/lib/estatus-solpeds";
import { fechaLocalHoy, formatDate } from "@/lib/utils";

// Mismo patrón que app/api/excel/reportes-trazabilidad/route.ts: re-arma
// los mismos filtros de la URL, llama a la función de datos sin paginar,
// nunca inventa una consulta aparte. Dos hojas (pedido explícito, sección
// 7): "Resumen" (una fila por ítem) y "Detalle OC" (una fila por cada
// orden vinculada, con sus recepciones/avances resumidos en una celda).
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const { filas } = await obtenerEstatusSolpeds({
    fechaDesde: searchParams.get("fechaDesde") ?? undefined,
    fechaHasta: searchParams.get("fechaHasta") ?? undefined,
    numeroSolped: searchParams.get("numeroSolped") ?? undefined,
    tipo: (searchParams.get("tipo") as "COMPRA" | "SERVICIO" | null) ?? undefined,
    areaDetalle: searchParams.get("areaDetalle") ?? undefined,
    solicitante: searchParams.get("solicitante") ?? undefined,
    estadoAprobacion: (searchParams.get("estadoAprobacion") as EstadoAprobacionSolped | null) ?? undefined,
    estadoCompra: (searchParams.get("estadoCompra") as EstadoCompraSolped | null) ?? undefined,
    estadoAtencion: (searchParams.get("estadoAtencion") as EstadoAtencionSolped | null) ?? undefined,
    producto: searchParams.get("producto") ?? undefined,
    numeroOC: searchParams.get("numeroOC") ?? undefined,
    proveedor: searchParams.get("proveedor") ?? undefined,
    busqueda: searchParams.get("busqueda") ?? undefined,
  });

  const filasResumen = filas.map((f) => ({
    "N.º SOLPED": f.solpedNumero,
    "Fecha de creación": formatDate(f.fechaCreacion),
    Tipo: f.tipo === "COMPRA" ? "Compra" : "Servicio",
    Área: f.areaDetalle,
    "Usuario generador": f.usuarioGeneradorNombre ?? "",
    Código: f.codigo,
    Descripción: f.descripcion,
    "U.M.": f.unidadMedida,
    Estado: ESTADO_GENERAL_LABEL[f.estadoGeneral],
    "Cant. solicitada": f.cantidadSolicitada,
    "Cant. aprobada": f.cantidadAprobada,
    "Cant. rechazada": f.cantidadRechazada,
    "Estado de aprobación": ESTADO_APROBACION_LABEL[f.estadoAprobacion],
    "Usuario que aprobó": f.usuarioAprobadorNombre ?? "",
    "Fecha de aprobación": f.fechaAprobacion ? formatDate(f.fechaAprobacion) : "",
    "Aprobada sin OC": f.cantidadSinOC,
    "Vinculada a OC": f.cantidadOrdenada,
    "N.º de OC": f.numeroOC ?? "",
    Proveedor: f.proveedorNombre ?? "",
    "Fecha generación OC": f.fechaGeneracionOC ? formatDate(f.fechaGeneracionOC) : "",
    "Generó la OC": f.usuarioGeneroOCNombre ?? "",
    "Aprobó la OC": f.usuarioAproboOCNombre ?? "",
    "Fecha aprobación OC": f.fechaAprobacionOC ? formatDate(f.fechaAprobacionOC) : "",
    "Estado de compra": ESTADO_COMPRA_LABEL[f.estadoCompra],
    "Cant. atendida": f.cantidadAtendida,
    "Pendiente de atención": f.cantidadPendienteAtencion,
    "1.ª atención": f.fechaPrimeraAtencion ? formatDate(f.fechaPrimeraAtencion) : "",
    "Última atención": f.fechaUltimaAtencion ? formatDate(f.fechaUltimaAtencion) : "",
    "Estado de atención": ESTADO_ATENCION_SOLPED_LABEL[f.estadoAtencion],
    "Precio ref. SOLPED (USD)": f.precioReferencialSolped ?? "",
    "Valorizado solicitado (USD)": f.valorizadoSolicitado ?? "",
    "Precio unitario OC (USD)": f.precioUnitarioOcEfectivo ?? "",
    "Valorizado comprado (USD)": f.valorizadoCompradoUsd,
    "Pendiente de compra (USD)": f.valorizadoPendienteCompra ?? "",
  }));

  const filasDetalleOC = filas.flatMap((f) =>
    f.ordenes.map((o) => ({
      "N.º SOLPED": f.solpedNumero,
      Código: f.codigo,
      Descripción: f.descripcion,
      "N.º de OC": o.ocNumero,
      Categoría: o.ocCategoria === "COMPRA" ? "Compra" : "Servicio",
      "Estado de la OC": o.ocEstado,
      "Fecha de generación": formatDate(o.ocFecha),
      Proveedor: o.proveedorNombre,
      "Generó la OC": o.creadoPorNombre ?? "",
      "Aprobó la OC": o.aprobadoPorNombre ?? "",
      "Fecha de aprobación": o.fechaAprobacion ? formatDate(o.fechaAprobacion) : "",
      Cantidad: o.cantidad,
      "Precio unitario": o.precioUnitario,
      Moneda: o.ocMoneda,
      "Precio unitario (USD)": o.precioUnitarioUsd,
      "Subtotal (USD)": o.subtotalUsd,
      "Posición cerrada": o.cerrado ? "Sí" : "No",
      "Motivo de rechazo/anulación": o.comentarioRechazo ?? "",
      Recepciones:
        o.recepciones.length > 0
          ? o.recepciones.map((r) => `${r.numero}: ${formatDate(r.fecha)} (${r.cantidad})`).join("; ")
          : "",
    }))
  );

  const libro = XLSX.utils.book_new();
  const hojaResumen = XLSX.utils.json_to_sheet(filasResumen);
  XLSX.utils.book_append_sheet(libro, hojaResumen, "Resumen");
  const hojaDetalle = XLSX.utils.json_to_sheet(filasDetalleOC);
  XLSX.utils.book_append_sheet(libro, hojaDetalle, "Detalle OC");

  const buffer = XLSX.write(libro, { type: "buffer", bookType: "xlsx" }) as Buffer;

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="estatus-solpeds_${fechaLocalHoy()}.xlsx"`,
    },
  });
}
