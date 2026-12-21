import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { getUsuarioActual } from "@/lib/auth/session";
import { generarTarjaPdf } from "@/lib/pdf/tarja-pdf";

export async function GET(_request: Request, { params }: { params: Promise<{ palletId: string }> }) {
  // Esta ruta está excluida del matcher del middleware (ver middleware.ts:
  // "api/pdf" queda afuera, para no bloquear la descarga directa) —
  // auditoría de seguridad, 2026-12-21: exige sesión por sí misma.
  const usuario = await getUsuarioActual();
  if (!usuario) {
    return NextResponse.json({ error: "Debes iniciar sesión para acceder a este documento." }, { status: 401 });
  }

  const { palletId } = await params;
  const pallet = await prisma.pallet.findUnique({
    where: { id: palletId },
    include: {
      tarja: true,
      lineas: {
        include: { tipoBandeja: true },
        orderBy: { numeroPallet: "asc" },
      },
    },
  });

  if (!pallet || !pallet.tarja) {
    return NextResponse.json({ error: "No se encontró la tarja de este pallet." }, { status: 404 });
  }

  const bytes = await generarTarjaPdf({
    tarjaNumero: pallet.tarja.numero,
    palletNumero: pallet.numero,
    fechaEmision: pallet.tarja.fechaEmision,
    lineas: pallet.lineas.map((l) => ({
      modulo: l.modulo,
      turno: l.turno,
      variedad: l.variedad,
      tipoBandeja: l.tipoBandeja.nombre,
      cantidadBandejas: l.cantidadBandejas,
      pesoNetoKg: Number(l.pesoNetoKg),
    })),
    totalBandejas: pallet.cantidadBandejas,
    pesoBrutoTotalKg: Number(pallet.pesoBrutoTotalKg),
    pesoTaraTotalKg: Number(pallet.pesoTaraTotalKg),
    pesoNetoTotalKg: Number(pallet.pesoNetoKg),
    palletAbierto: pallet.estado === "ABIERTO",
  });

  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${pallet.tarja.numero}.pdf"`,
    },
  });
}
