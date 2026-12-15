import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { obtenerEstatusOrdenesCompra, ESTADO_ATENCION_OC_LABEL, ESTADO_GENERAL_OC_LABEL } from "@/lib/estatus-ordenes-compra";
import { fechaLocalHoy, formatDate } from "@/lib/utils";

// Mismo patrón que app/api/excel/estatus-solpeds/route.ts: re-arma los
// mismos filtros de la URL, llama a la función de datos sin paginar. Dos
// hojas: "Resumen" (una fila por ítem de OC) y "Recepciones" (una fila por
// cada recepción/avance ligado, aplanado).
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const { filas } = await obtenerEstatusOrdenesCompra({
    fechaDesde: searchParams.get("fechaDesde") ?? undefined,
    fechaHasta: searchParams.get("fechaHasta") ?? undefined,
    tipo: (searchParams.get("tipo") as "COMPRA" | "SERVICIO" | null) ?? undefined,
    busqueda: searchParams.get("busqueda") ?? undefined,
  });

  const filasResumen = filas.map((f) => ({
    "N.º OC/OS": f.ocNumero,
    Tipo: f.ocCategoria === "COMPRA" ? "Compra" : "Servicio",
    "Fecha de generación": formatDate(f.ocFecha),
    Proveedor: f.proveedorNombre,
    "Generó la OC": f.usuarioGeneroNombre ?? "",
    "Aprobó la OC": f.usuarioAproboNombre ?? "",
    "Fecha de aprobación": f.fechaAprobacion ? formatDate(f.fechaAprobacion) : "",
    Código: f.codigo,
    Descripción: f.descripcion,
    "U.M.": f.unidadMedida,
    Estado: ESTADO_GENERAL_OC_LABEL[f.estadoGeneral],
    "N.º SOLPED de origen": f.solpedNumero ?? "",
    Solicitante: f.usuarioSolicitanteNombre ?? "",
    "Fecha de solicitud": f.fechaSolicitud ? formatDate(f.fechaSolicitud) : "",
    "Cant. solicitada original": f.cantidadSolicitadaOriginal ?? "",
    Cantidad: f.cantidad,
    "Precio unitario": f.precioUnitario,
    Moneda: f.ocMoneda,
    "Subtotal (USD)": f.subtotalUsd,
    "Cant. atendida": f.cantidadAtendida,
    "Pendiente de atención": f.cantidadPendienteAtencion,
    "1.ª atención": f.fechaPrimeraAtencion ? formatDate(f.fechaPrimeraAtencion) : "",
    "Última atención": f.fechaUltimaAtencion ? formatDate(f.fechaUltimaAtencion) : "",
    "Estado de atención": ESTADO_ATENCION_OC_LABEL[f.estadoAtencion],
    "Valorizado atendido (USD)": f.valorizadoAtendidoUsd,
    "Valorizado pendiente (USD)": f.valorizadoPendienteUsd,
  }));

  const filasRecepciones = filas.flatMap((f) =>
    f.recepciones.map((r) => ({
      "N.º OC/OS": f.ocNumero,
      Código: f.codigo,
      Descripción: f.descripcion,
      "N.º / Registro": r.numero,
      Fecha: formatDate(r.fecha),
      Cantidad: r.cantidad,
    }))
  );

  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(filasResumen), "Resumen");
  XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(filasRecepciones), "Recepciones");

  const buffer = XLSX.write(libro, { type: "buffer", bookType: "xlsx" }) as Buffer;

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="estatus-ordenes-compra_${fechaLocalHoy()}.xlsx"`,
    },
  });
}
