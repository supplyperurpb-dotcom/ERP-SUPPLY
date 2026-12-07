import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/db/prisma";
import { formatDate, fechaLocalHoy } from "@/lib/utils";

const ESTADO_LABEL: Record<string, string> = {
  BORRADOR: "Borrador",
  CULMINADO: "Culminado",
};

const ESTADO_PALLET_LABEL: Record<string, string> = {
  ABIERTO: "Abierto",
  CERRADO: "Cerrado",
  SEPARADO: "Separada",
};

export async function GET() {
  const despachos = await prisma.despacho.findMany({
    include: {
      tarjas: {
        include: {
          pallet: {
            include: {
              lineas: { include: { proveedor: { select: { razonSocial: true } } } },
            },
          },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  type Fila = {
    "N.º Despacho": string;
    Estado: string;
    "Placa del camión": string;
    Conductor: string;
    "Fecha de despacho": string;
    Hora: string;
    "Guía de remisión": string;
    "Fecha de culminación": string;
    "N.º Tarja": string;
    "N.º Pallet": string;
    "Estado del pallet": string;
    Fundo: string;
    Módulo: string;
    Turno: string;
    Variedad: string;
    Formato: string;
    "Tipo de producto": string;
    Bandejas: number;
    "Peso bruto (kg)": number;
    "Peso tara (kg)": number;
    "Peso neto (kg)": number;
  };

  const filas: Fila[] = [];

  for (const d of despachos) {
    const datosComunes = {
      "N.º Despacho": d.numero,
      Estado: ESTADO_LABEL[d.estado] ?? d.estado,
      "Placa del camión": d.placaCamion,
      Conductor: d.conductor,
      "Fecha de despacho": formatDate(d.fechaDespacho),
      Hora: d.horaDespacho ?? "",
      "Guía de remisión": d.numeroGuiaRemision ?? "",
      "Fecha de culminación": d.culminadoEn ? formatDate(d.culminadoEn) : "",
    };

    if (d.tarjas.length === 0) {
      filas.push({
        ...datosComunes,
        "N.º Tarja": "",
        "N.º Pallet": "",
        "Estado del pallet": "",
        Fundo: "",
        Módulo: "",
        Turno: "",
        Variedad: "",
        Formato: "",
        "Tipo de producto": "",
        Bandejas: 0,
        "Peso bruto (kg)": 0,
        "Peso tara (kg)": 0,
        "Peso neto (kg)": 0,
      });
      continue;
    }

    for (const t of d.tarjas) {
      const p = t.pallet;
      const fundos = [...new Set(p.lineas.map((l) => l.proveedor.razonSocial))].join(", ");
      const variedades = [...new Set(p.lineas.map((l) => l.variedad))].join(", ");
      const formatos = [...new Set(p.lineas.map((l) => l.formato))].join(", ");
      const tiposProducto = [...new Set(p.lineas.map((l) => l.tipoProducto))].join(", ");

      // Módulo y Turno van en una fila por cada combinación distinta (pedido
      // explícito, 2026-12-07: no concatenar varios módulos/turnos en una
      // misma celda) — se repite el resto de datos de la tarja/despacho.
      const modulosTurnos = [
        ...new Map(p.lineas.map((l) => [`${l.modulo}|${l.turno}`, { modulo: l.modulo, turno: l.turno }])).values(),
      ];
      const combinaciones = modulosTurnos.length > 0 ? modulosTurnos : [{ modulo: "", turno: "" }];

      for (const { modulo, turno } of combinaciones) {
        filas.push({
          ...datosComunes,
          "N.º Tarja": t.numero,
          "N.º Pallet": p.numero,
          "Estado del pallet": ESTADO_PALLET_LABEL[p.estado] ?? p.estado,
          Fundo: fundos,
          Módulo: modulo,
          Turno: turno,
          Variedad: variedades,
          Formato: formatos,
          "Tipo de producto": tiposProducto,
          Bandejas: p.cantidadBandejas,
          "Peso bruto (kg)": Number(p.pesoBrutoTotalKg),
          "Peso tara (kg)": Number(p.pesoTaraTotalKg),
          "Peso neto (kg)": Number(p.pesoNetoKg),
        });
      }
    }
  }

  const hoja = XLSX.utils.json_to_sheet(filas);
  hoja["!cols"] = [
    { wch: 14 }, // N.º Despacho
    { wch: 12 }, // Estado
    { wch: 14 }, // Placa
    { wch: 22 }, // Conductor
    { wch: 14 }, // Fecha de despacho
    { wch: 8 }, // Hora
    { wch: 18 }, // Guía de remisión
    { wch: 16 }, // Fecha de culminación
    { wch: 14 }, // N.º Tarja
    { wch: 14 }, // N.º Pallet
    { wch: 14 }, // Estado del pallet
    { wch: 24 }, // Fundo
    { wch: 14 }, // Módulo
    { wch: 10 }, // Turno
    { wch: 16 }, // Variedad
    { wch: 18 }, // Formato
    { wch: 16 }, // Tipo de producto
    { wch: 10 }, // Bandejas
    { wch: 14 }, // Peso bruto
    { wch: 14 }, // Peso tara
    { wch: 14 }, // Peso neto
  ];

  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hoja, "Despachos");
  const buffer = XLSX.write(libro, { type: "buffer", bookType: "xlsx" }) as Buffer;

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="despachos-acopio_${fechaLocalHoy()}.xlsx"`,
    },
  });
}
