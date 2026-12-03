import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/db/prisma";
import { codigoAprobador, formatDate } from "@/lib/utils";
import { CATEGORIAS_COMPRA, TIPOS_ORDEN, AREAS_EMPRESA, ROLES_APROBADOR_ESPECIAL } from "@/lib/constants/compras";
import { MONEDAS } from "@/lib/constants/moneda";
import { getUsuarioActual } from "@/lib/auth/session";
import { obtenerOrdenesCompraVisibles } from "@/lib/compras";
import type { EstadoDocumento } from "@prisma/client";

const ESTADO_LABEL: Record<EstadoDocumento, string> = {
  BORRADOR: "Borrador",
  PENDIENTE: "Pendiente VB",
  APROBADO: "Aprobada",
  RECHAZADO: "Rechazada",
  ANULADO: "Anulada",
};

const ESTADO_FIRMA_LABEL: Record<string, string> = {
  PENDIENTE: "Pendiente",
  APROBADO: "Aprobado",
  RECHAZADO: "Rechazado",
};

function nombreCentroCosto(valor: string): string {
  return AREAS_EMPRESA.find((a) => a.valor === valor)?.nombre ?? valor;
}

function nombreRolEspecial(valor: string): string {
  return ROLES_APROBADOR_ESPECIAL.find((r) => r.valor === valor)?.nombre ?? valor;
}

export async function GET() {
  // Mismo límite de visibilidad que la lista en pantalla (ver
  // obtenerOrdenesCompraVisibles en lib/compras.ts): el export nunca debe
  // mostrar una OC/OS que ese usuario no vería ahí.
  const usuario = await getUsuarioActual();
  const { ordenes } = await obtenerOrdenesCompraVisibles(usuario, { items: { include: { sku: true } } });

  // Comprador / aprobador / firmantes: mismo código de 2 letras + apellido
  // que en la lista (codigoAprobador) — un solo query por todos los ids
  // distintos que aparezcan (creador, aprobador agregado, cada firma).
  const idsUsuario = new Set<string>();
  for (const orden of ordenes) {
    if (orden.creadoPorId) idsUsuario.add(orden.creadoPorId);
    if (orden.aprobadoPorId) idsUsuario.add(orden.aprobadoPorId);
    for (const f of orden.firmas) if (f.usuarioId) idsUsuario.add(f.usuarioId);
  }
  const usuarios = idsUsuario.size > 0 ? await prisma.usuario.findMany({ where: { id: { in: [...idsUsuario] } } }) : [];
  const codigoPorId = new Map(usuarios.map((u) => [u.id, codigoAprobador(u.nombres, u.apellidos)]));

  type Fila = {
    Número: string;
    Categoría: string;
    "Tipo de orden": string;
    "Vigente hasta": string;
    Proveedor: string;
    "Doc. proveedor": string;
    Estado: string;
    Fecha: string;
    Hora: string;
    "Fecha de entrega": string;
    "Condición de pago": string;
    "Lugar de entrega": string;
    Moneda: string;
    "Subtotal OC": number;
    "IGV OC": number;
    "Monto total OC": number;
    Comprador: string;
    "Aprobado por": string;
    "Fecha de aprobación": string;
    "Comentario de rechazo": string;
    Firmas: string;
    Observaciones: string;
    Código: string;
    Producto: string;
    "Descripción del servicio": string;
    Cantidad: number;
    Unidad: string;
    "Precio unitario": number;
    "Subtotal línea": number;
    Gravado: string;
    "Centro de costo": string;
    Campo: string;
    Cerrado: string;
    "Motivo de cierre": string;
  };

  const filas: Fila[] = [];

  for (const orden of ordenes) {
    const datosComunes = {
      Número: orden.numero,
      Categoría: CATEGORIAS_COMPRA.find((c) => c.valor === orden.categoria)?.nombre ?? orden.categoria,
      "Tipo de orden": TIPOS_ORDEN.find((t) => t.valor === orden.tipoOrden)?.nombre ?? orden.tipoOrden,
      "Vigente hasta": orden.vigenteHasta ? formatDate(orden.vigenteHasta) : "",
      Proveedor: orden.proveedor.razonSocial,
      "Doc. proveedor": orden.proveedor.numeroDocumento,
      Estado: ESTADO_LABEL[orden.estado],
      Fecha: formatDate(orden.fecha),
      Hora: orden.hora ?? "",
      "Fecha de entrega": orden.fechaEntrega ? formatDate(orden.fechaEntrega) : "",
      "Condición de pago": orden.condicionPago ?? "",
      "Lugar de entrega": orden.lugarEntrega ?? "",
      Moneda: MONEDAS.find((m) => m.codigo === orden.moneda)?.nombre ?? orden.moneda,
      "Subtotal OC": Number(orden.subtotal),
      "IGV OC": Number(orden.igv),
      "Monto total OC": Number(orden.montoTotal),
      Comprador: orden.creadoPorId ? (codigoPorId.get(orden.creadoPorId) ?? "") : "",
      "Aprobado por": orden.aprobadoPorId ? (codigoPorId.get(orden.aprobadoPorId) ?? "") : "",
      "Fecha de aprobación": orden.fechaAprobacion ? formatDate(orden.fechaAprobacion) : "",
      "Comentario de rechazo": orden.comentarioRechazo ?? "",
      Firmas: orden.firmas
        .map((f) => {
          const quien = f.usuarioId ? (codigoPorId.get(f.usuarioId) ?? "") : "automático";
          return `${nombreRolEspecial(f.rol)}: ${ESTADO_FIRMA_LABEL[f.estado] ?? f.estado} (${quien})`;
        })
        .join("; "),
      Observaciones: orden.observaciones ?? "",
    };

    if (orden.items.length === 0) {
      filas.push({
        ...datosComunes,
        Código: "",
        Producto: "",
        "Descripción del servicio": "",
        Cantidad: 0,
        Unidad: "",
        "Precio unitario": 0,
        "Subtotal línea": 0,
        Gravado: "",
        "Centro de costo": "",
        Campo: "",
        Cerrado: "",
        "Motivo de cierre": "",
      });
      continue;
    }

    for (const item of orden.items) {
      filas.push({
        ...datosComunes,
        Código: item.sku.codigo,
        Producto: item.sku.descripcion,
        "Descripción del servicio": item.descripcion ?? "",
        Cantidad: Number(item.cantidad),
        Unidad: item.unidadMedida ?? item.sku.unidadMedida,
        "Precio unitario": Number(item.precioUnitario),
        "Subtotal línea": Number(item.subtotal),
        Gravado: item.gravado ? "Sí" : "No",
        "Centro de costo": nombreCentroCosto(item.centroCosto),
        Campo: item.campo ?? "",
        Cerrado: item.cerrado ? "Sí" : "No",
        "Motivo de cierre": item.motivoCierre ?? "",
      });
    }
  }

  const hoja = XLSX.utils.json_to_sheet(filas);
  hoja["!cols"] = [
    { wch: 16 }, // Número
    { wch: 10 }, // Categoría
    { wch: 10 }, // Tipo de orden
    { wch: 12 }, // Vigente hasta
    { wch: 30 }, // Proveedor
    { wch: 14 }, // Doc. proveedor
    { wch: 12 }, // Estado
    { wch: 12 }, // Fecha
    { wch: 8 }, // Hora
    { wch: 14 }, // Fecha de entrega
    { wch: 18 }, // Condición de pago
    { wch: 20 }, // Lugar de entrega
    { wch: 10 }, // Moneda
    { wch: 14 }, // Subtotal OC
    { wch: 12 }, // IGV OC
    { wch: 14 }, // Monto total OC
    { wch: 10 }, // Comprador
    { wch: 12 }, // Aprobado por
    { wch: 16 }, // Fecha de aprobación
    { wch: 30 }, // Comentario de rechazo
    { wch: 40 }, // Firmas
    { wch: 30 }, // Observaciones
    { wch: 14 }, // Código
    { wch: 30 }, // Producto
    { wch: 30 }, // Descripción del servicio
    { wch: 12 }, // Cantidad
    { wch: 10 }, // Unidad
    { wch: 14 }, // Precio unitario
    { wch: 14 }, // Subtotal línea
    { wch: 10 }, // Gravado
    { wch: 20 }, // Centro de costo
    { wch: 22 }, // Campo
    { wch: 10 }, // Cerrado
    { wch: 30 }, // Motivo de cierre
  ];

  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hoja, "Órdenes de compra");
  const buffer = XLSX.write(libro, { type: "buffer", bookType: "xlsx" }) as Buffer;

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="ordenes-de-compra.xlsx"`,
    },
  });
}
