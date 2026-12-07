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

// El "proveedor" del modelo Proveedor es, en este flujo, el fundo de origen
// de la fruta (ej. "Achirana Blue"), no una empresa externa — el productor
// real es siempre REITER PERUVIAN BERRY SA. Se muestra fijo solo en el
// Excel (no hay nada que elegir por ingreso, así que no se agrega un campo
// al formulario de Ingresos para esto).
const PRODUCTOR = "REITER PERUVIAN BERRY SA";
const RUC_PRODUCTOR = "20610390341";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const desde = searchParams.get("desde") ?? undefined;
  const hasta = searchParams.get("hasta") ?? undefined;

  const fechaIngreso = rangoFechaIngreso(desde, hasta);

  const ingresos = await prisma.ingresoFruta.findMany({
    where: fechaIngreso ? { fechaIngreso } : undefined,
    include: {
      pallets: {
        include: {
          tipoBandeja: true,
          tipoPallet: true,
          proveedor: true,
          // Para el despacho de SALIDA de esta fruta (no el ingreso): un
          // Pallet/PalletIndustrial cerrado genera su Tarja/TarjaIndustrial
          // (ver lib/tarjas.ts), y esa tarja recién queda ligada a un
          // Despacho/DespachoIndustrial cuando se despacha — pedido
          // explícito: fecha/placa/conductor/guía de ESE despacho.
          pallet: { include: { tarja: { include: { despacho: true } } } },
          palletIndustrial: { include: { tarja: { include: { despacho: true } } } },
        },
        orderBy: { numeroPallet: "asc" },
      },
    },
    orderBy: { fechaIngreso: "desc" },
  });

  // Una línea puede venir de un Pallet normal o de un PalletIndustrial
  // (Descarte Campo) — nunca ambos a la vez (ver comentario de
  // IngresoFrutaPallet.palletId en schema.prisma).
  function despachoDeLinea(linea: (typeof ingresos)[number]["pallets"][number]) {
    return linea.pallet?.tarja?.despacho ?? linea.palletIndustrial?.tarja?.despacho ?? null;
  }

  type Fila = {
    "Número de ingreso": string;
    Productor: string;
    RUC: string;
    Fundo: string;
    Placa: string;
    Conductor: string;
    "Fecha de cosecha": string;
    "Fecha de ingreso": string;
    "Hora de ingreso": string;
    Estado: string;
    "Módulo": string;
    Turno: string;
    Variedad: string;
    Formato: string;
    "Tipo de producto": string;
    "Tipo de bandeja": string;
    "Tipo de pallet": string;
    "Cantidad de bandejas": number;
    "Peso bruto (kg)": number;
    "Tara (kg)": number;
    "Peso neto (kg)": number;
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
        Productor: PRODUCTOR,
        RUC: RUC_PRODUCTOR,
        Fundo: "",
        Placa: ingreso.placaTransporte ?? "",
        Conductor: ingreso.conductor ?? "",
        "Fecha de cosecha": formatDate(ingreso.fechaCosecha),
        "Fecha de ingreso": formatDate(ingreso.fechaIngreso, { timeZone: "America/Lima" }),
        "Hora de ingreso": ingreso.horaIngreso ?? "",
        Estado: ESTADO_LABEL[ingreso.estado],
        "Módulo": "",
        Turno: "",
        Variedad: "",
        Formato: "",
        "Tipo de producto": "",
        "Tipo de bandeja": "",
        "Tipo de pallet": "",
        "Cantidad de bandejas": 0,
        "Peso bruto (kg)": 0,
        "Tara (kg)": 0,
        "Peso neto (kg)": 0,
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
      const despacho = despachoDeLinea(linea);
      filas.push({
        "Número de ingreso": ingreso.numero,
        Productor: PRODUCTOR,
        RUC: RUC_PRODUCTOR,
        Fundo: linea.proveedor.razonSocial,
        Placa: ingreso.placaTransporte ?? "",
        Conductor: ingreso.conductor ?? "",
        "Fecha de cosecha": formatDate(ingreso.fechaCosecha),
        "Fecha de ingreso": formatDate(ingreso.fechaIngreso, { timeZone: "America/Lima" }),
        "Hora de ingreso": ingreso.horaIngreso ?? "",
        Estado: ESTADO_LABEL[ingreso.estado],
        "Módulo": linea.modulo,
        Turno: linea.turno,
        Variedad: linea.variedad,
        Formato: linea.formato,
        "Tipo de producto": linea.tipoProducto,
        "Tipo de bandeja": linea.tipoBandeja.nombre,
        "Tipo de pallet": linea.tipoPallet?.nombre ?? "",
        "Cantidad de bandejas": linea.cantidadBandejas,
        "Peso bruto (kg)": Number(linea.pesoBrutoTotalKg),
        "Tara (kg)": Number(linea.pesoTaraTotalKg),
        "Peso neto (kg)": Number(linea.pesoNetoKg),
        "Pallet asignado": linea.pallet
          ? linea.pallet.numero
          : linea.palletIndustrial
            ? `${linea.palletIndustrial.numero} (Industrial)`
            : "",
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
    { wch: 16 }, // Número de ingreso
    { wch: 26 }, // Productor
    { wch: 14 }, // RUC
    { wch: 20 }, // Fundo
    { wch: 10 }, // Placa
    { wch: 22 }, // Conductor
    { wch: 14 }, // Fecha de cosecha
    { wch: 14 }, // Fecha de ingreso
    { wch: 12 }, // Hora de ingreso
    { wch: 12 }, // Estado
    { wch: 12 }, // Módulo
    { wch: 10 }, // Turno
    { wch: 12 }, // Variedad
    { wch: 16 }, // Formato
    { wch: 16 }, // Tipo de producto
    { wch: 20 }, // Tipo de bandeja
    { wch: 20 }, // Tipo de pallet
    { wch: 12 }, // Cantidad de bandejas
    { wch: 14 }, // Peso bruto
    { wch: 12 }, // Tara
    { wch: 14 }, // Peso neto
    { wch: 14 }, // Pallet asignado
    { wch: 14 }, // Fecha de despacho
    { wch: 14 }, // Placa de despacho
    { wch: 22 }, // Conductor de despacho
    { wch: 22 }, // Guía de remisión de despacho
    { wch: 30 }, // Observaciones
  ];

  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hoja, "Ingresos");

  const buffer = XLSX.write(libro, { type: "buffer", bookType: "xlsx" }) as Buffer;

  const sufijoFecha = desde || hasta ? `_${desde ?? "inicio"}_a_${hasta ?? "hoy"}` : "";

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="ingresos-materia-prima${sufijoFecha}.xlsx"`,
    },
  });
}
