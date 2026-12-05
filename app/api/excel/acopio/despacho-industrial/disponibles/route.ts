import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/db/prisma";
import { fechaLocalHoy } from "@/lib/utils";

export async function GET() {
  // Mismo filtro que acopio/despacho-industrial/nuevo/page.tsx: solo
  // tarjas de pallets CERRADOS que todavía no salieron en un despacho.
  const tarjas = await prisma.tarjaIndustrial.findMany({
    where: { despachoId: null, pallet: { estado: "CERRADO" } },
    include: {
      pallet: {
        include: {
          lineas: { select: { variedad: true } },
          lineasFruta: { select: { variedad: true } },
          lineasSeparacion: { select: { variedad: true } },
        },
      },
    },
    orderBy: { numero: "asc" },
  });

  type Fila = {
    Tarja: string;
    Pallet: string;
    Variedad: string;
    Bandejas: number;
    "Peso neto (kg)": number;
    "Peso bruto (kg)": number;
  };

  const filas: Fila[] = tarjas.map((t) => {
    const variedad = [
      ...new Set([
        ...t.pallet.lineas.map((l) => l.variedad),
        ...t.pallet.lineasFruta.map((l) => l.variedad),
        ...t.pallet.lineasSeparacion.map((l) => l.variedad),
      ]),
    ].join(", ");
    return {
      Tarja: t.numero,
      Pallet: t.pallet.numero,
      Variedad: variedad,
      Bandejas: t.pallet.cantidadBandejas,
      "Peso neto (kg)": Number(t.pallet.pesoNetoKg),
      "Peso bruto (kg)": Number(t.pallet.pesoBrutoTotalKg),
    };
  });

  const hoja = XLSX.utils.json_to_sheet(filas);
  hoja["!cols"] = [{ wch: 16 }, { wch: 16 }, { wch: 20 }, { wch: 10 }, { wch: 14 }, { wch: 14 }];

  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hoja, "Tarjas disponibles");
  const buffer = XLSX.write(libro, { type: "buffer", bookType: "xlsx" }) as Buffer;

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="tarjas-industrial-disponibles_${fechaLocalHoy()}.xlsx"`,
    },
  });
}
