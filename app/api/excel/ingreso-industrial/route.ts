import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/db/prisma";
import { formatDate, rangoFechaIngreso } from "@/lib/utils";
import type { EstadoDocumento } from "@prisma/client";

const ESTADO_LABEL: Record<EstadoDocumento, string> = {
  BORRADOR: "Borrador",
  PENDIENTE: "Pendiente",
  APROBADO: "Aprobado",
  RECHAZADO: "Rechazado",
  ANULADO: "Anulado",
};

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const desde = searchParams.get("desde") ?? undefined;
  const hasta = searchParams.get("hasta") ?? undefined;

  const fechaIngreso = rangoFechaIngreso(desde, hasta);

  const ingresos = await prisma.ingresoIndustrial.findMany({
    where: fechaIngreso ? { fechaIngreso } : undefined,
    include: {
      proveedor: { select: { razonSocial: true } },
      pallets: {
        include: {
          tipoBandeja: true,
          tipoPallet: true,
          // Para el despacho de SALIDA de este descarte (no el ingreso):
          // mismo criterio que app/api/excel/ingresos/route.ts.
          pallet: { include: { tarja: { include: { despacho: true } } } },
        },
        orderBy: { numeroPallet: "asc" },
      },
    },
    orderBy: { fechaIngreso: "desc" },
  });

  type Fila = {
    "Número de ingreso": string;
    Fundo: string;
    Placa: string;
    Conductor: string;
    "N.º Guía de remisión": string;
    "Fecha de ingreso": string;
    "Hora de ingreso": string;
    Estado: string;
    "Fecha de cosecha": string;
    Variedad: string;
    "Tipo de producto": string;
    "Tipo de bandeja": string;
    "Tipo de pallet": string;
    "Cantidad de bandejas": number;
    "Peso bruto (kg)": number;
    "Tara (kg)": number;
    "Peso neto (kg)": number;
    "Peso neto guía remisión (kg)": number | string;
    "Pallet asignado": string;
    "Fecha de despacho": string;
    "Placa de despacho": string;
    "Conductor de despacho": string;
    "Guía de remisión de despacho": string;
    Observaciones: string;
  };

  const filas: Fila[] = [];

  for (const ingreso of ingresos) {
    if (ingreso.pallets.length === 0) {
      filas.push({
        "Número de ingreso": ingreso.numero,
        Fundo: ingreso.proveedor?.razonSocial ?? "",
        Placa: ingreso.placaTransporte ?? "",
        Conductor: ingreso.conductor ?? "",
        "N.º Guía de remisión": ingreso.numeroGuiaRemision ?? "",
        "Fecha de ingreso": formatDate(ingreso.fechaIngreso, { timeZone: "America/Lima" }),
        "Hora de ingreso": ingreso.horaIngreso ?? "",
        Estado: ESTADO_LABEL[ingreso.estado],
        "Fecha de cosecha": "",
        Variedad: "",
        "Tipo de producto": "",
        "Tipo de bandeja": "",
        "Tipo de pallet": "",
        "Cantidad de bandejas": 0,
        "Peso bruto (kg)": 0,
        "Tara (kg)": 0,
        "Peso neto (kg)": 0,
        "Peso neto guía remisión (kg)": "",
        "Pallet asignado": "",
        "Fecha de despacho": "",
        "Placa de despacho": "",
        "Conductor de despacho": "",
        "Guía de remisión de despacho": "",
        Observaciones: ingreso.observaciones ?? "",
      });
      continue;
    }

    for (const linea of ingreso.pallets) {
      const despacho = linea.pallet.tarja?.despacho ?? null;
      filas.push({
        "Número de ingreso": ingreso.numero,
        Fundo: ingreso.proveedor?.razonSocial ?? "",
        Placa: ingreso.placaTransporte ?? "",
        Conductor: ingreso.conductor ?? "",
        "N.º Guía de remisión": ingreso.numeroGuiaRemision ?? "",
        "Fecha de ingreso": formatDate(ingreso.fechaIngreso, { timeZone: "America/Lima" }),
        "Hora de ingreso": ingreso.horaIngreso ?? "",
        Estado: ESTADO_LABEL[ingreso.estado],
        "Fecha de cosecha": formatDate(linea.fechaCosecha),
        Variedad: linea.variedad,
        "Tipo de producto": linea.tipoProducto,
        "Tipo de bandeja": linea.tipoBandeja.nombre,
        "Tipo de pallet": linea.tipoPallet?.nombre ?? "",
        "Cantidad de bandejas": linea.cantidadBandejas,
        "Peso bruto (kg)": Number(linea.pesoBrutoTotalKg),
        "Tara (kg)": Number(linea.pesoTaraTotalKg),
        "Peso neto (kg)": Number(linea.pesoNetoKg),
        "Peso neto guía remisión (kg)": linea.pesoNetoGrKg ? Number(linea.pesoNetoGrKg) : "",
        "Pallet asignado": linea.pallet.numero,
        "Fecha de despacho": despacho ? formatDate(despacho.fechaDespacho, { timeZone: "America/Lima" }) : "",
        "Placa de despacho": despacho?.placaCamion ?? "",
        "Conductor de despacho": despacho?.conductor ?? "",
        "Guía de remisión de despacho": despacho?.numeroGuiaRemision ?? "",
        Observaciones: ingreso.observaciones ?? "",
      });
    }
  }

  const hoja = XLSX.utils.json_to_sheet(filas);
  hoja["!cols"] = [
    { wch: 18 }, // Número de ingreso
    { wch: 20 }, // Fundo
    { wch: 10 }, // Placa
    { wch: 22 }, // Conductor
    { wch: 18 }, // N.º Guía de remisión
    { wch: 14 }, // Fecha de ingreso
    { wch: 12 }, // Hora de ingreso
    { wch: 12 }, // Estado
    { wch: 14 }, // Fecha de cosecha
    { wch: 12 }, // Variedad
    { wch: 16 }, // Tipo de producto
    { wch: 20 }, // Tipo de bandeja
    { wch: 20 }, // Tipo de pallet
    { wch: 12 }, // Cantidad de bandejas
    { wch: 14 }, // Peso bruto
    { wch: 12 }, // Tara
    { wch: 14 }, // Peso neto
    { wch: 20 }, // Peso neto guía remisión
    { wch: 16 }, // Pallet asignado
    { wch: 14 }, // Fecha de despacho
    { wch: 14 }, // Placa de despacho
    { wch: 22 }, // Conductor de despacho
    { wch: 22 }, // Guía de remisión de despacho
    { wch: 30 }, // Observaciones
  ];

  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hoja, "Ingreso Industrial");

  const buffer = XLSX.write(libro, { type: "buffer", bookType: "xlsx" }) as Buffer;

  const sufijoFecha = desde || hasta ? `_${desde ?? "inicio"}_a_${hasta ?? "hoy"}` : "";

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="ingreso-industrial-planta${sufijoFecha}.xlsx"`,
    },
  });
}
