import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { getUsuarioActual } from "@/lib/auth/session";
import { generarTarjaIndustrialPdf } from "@/lib/pdf/tarja-industrial-pdf";

export async function GET(_request: Request, { params }: { params: Promise<{ palletId: string }> }) {
  // Esta ruta está excluida del matcher del middleware (ver middleware.ts:
  // "api/pdf" queda afuera, para no bloquear la descarga directa) —
  // auditoría de seguridad, 2026-12-21: exige sesión por sí misma.
  const usuario = await getUsuarioActual();
  if (!usuario) {
    return NextResponse.json({ error: "Debes iniciar sesión para acceder a este documento." }, { status: 401 });
  }

  const { palletId } = await params;
  const pallet = await prisma.palletIndustrial.findUnique({
    where: { id: palletId },
    include: {
      tarja: true,
      lineas: {
        include: { tipoBandeja: true },
        orderBy: { numeroPallet: "asc" },
      },
      lineasFruta: {
        include: { tipoBandeja: true },
        orderBy: { numeroPallet: "asc" },
      },
      lineasSeparacion: {
        include: { tipoBandeja: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!pallet || !pallet.tarja) {
    return NextResponse.json({ error: "No se encontró la tarja de este pallet." }, { status: 404 });
  }

  // Para Descarte Campo el tipo de producto es siempre fijo. Para Descarte
  // Planta / Separación ahora puede ser "Descarte Planta" o "Desmedro"
  // (pedido explícito, 2026-12-02) — se lee el valor real de la primera
  // línea, ya que dentro de un mismo pallet nunca se mezcla (ver
  // validarUniformidadEnGrupo en lib/pallets-industrial.ts).
  const tipoProducto =
    pallet.origen === "DESCARTE_CAMPO"
      ? "Descarte Campo"
      : (pallet.lineas[0]?.tipoProducto ?? pallet.lineasSeparacion[0]?.tipoProducto ?? "Descarte Planta");

  const bytes = await generarTarjaIndustrialPdf({
    tarjaNumero: pallet.tarja.numero,
    palletNumero: pallet.numero,
    fechaEmision: pallet.tarja.fechaEmision,
    tipoProducto,
    lineas: [
      ...pallet.lineas.map((l) => ({
        variedad: l.variedad,
        tipoBandeja: l.tipoBandeja.nombre,
        cantidadBandejas: l.cantidadBandejas,
        pesoNetoKg: Number(l.pesoNetoKg),
      })),
      ...pallet.lineasFruta.map((l) => ({
        variedad: l.variedad,
        tipoBandeja: l.tipoBandeja.nombre,
        cantidadBandejas: l.cantidadBandejas,
        pesoNetoKg: Number(l.pesoNetoKg),
      })),
      ...pallet.lineasSeparacion.map((l) => ({
        variedad: l.variedad,
        tipoBandeja: l.tipoBandeja.nombre,
        cantidadBandejas: l.cantidadBandejas,
        pesoNetoKg: Number(l.pesoNetoKg),
      })),
    ],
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
