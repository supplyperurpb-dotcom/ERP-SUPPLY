import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { prisma } from "@/lib/db/prisma";
import { SeparacionTarjaForm } from "./separacion-tarja-form";

export default async function SepararTarjaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const pallet = await prisma.palletIndustrial.findUnique({
    where: { id },
    include: {
      tarja: true,
      lineas: { select: { variedad: true, tipoProducto: true, fechaCosecha: true } },
      lineasSeparacion: { select: { variedad: true, tipoProducto: true, fechaCosecha: true } },
      lineasFruta: { select: { variedad: true } },
    },
  });

  if (!pallet) notFound();

  const bloqueado =
    pallet.estado === "SEPARADO"
      ? "Esta tarja ya fue separada antes."
      : pallet.tarja?.despachoId
        ? "Esta tarja ya fue asignada a un despacho, no se puede separar."
        : null;

  if (bloqueado) {
    return (
      <div>
        <Link
          href={`/acopio/tarjas-industrial/${id}`}
          className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver al detalle de {pallet.numero}
        </Link>
        <PageHeader titulo="No se puede separar esta tarja" descripcion={bloqueado} />
      </div>
    );
  }

  const [tiposBandejaDb, tiposPalletDb, palletsAbiertosDb] = await Promise.all([
    prisma.tipoBandeja.findMany({ where: { activo: true }, orderBy: { nombre: "asc" } }),
    prisma.tipoPallet.findMany({ where: { activo: true }, orderBy: { nombre: "asc" } }),
    prisma.palletIndustrial.findMany({
      where: { estado: "ABIERTO", origen: { in: ["DESCARTE_PLANTA", "SEPARACION"] }, id: { not: id } },
      orderBy: { numero: "asc" },
    }),
  ]);

  // Se mapea explícitamente a objetos planos: el campo Decimal de Prisma no
  // se puede pasar tal cual a un Client Component (ver lib/utils.ts).
  const tiposBandeja = tiposBandejaDb.map((t) => ({ id: t.id, nombre: t.nombre, pesoTaraKg: t.pesoTaraKg.toString() }));
  const tiposPallet = tiposPalletDb.map((t) => ({ id: t.id, nombre: t.nombre, pesoTaraKg: t.pesoTaraKg.toString() }));
  const palletsAbiertos = palletsAbiertosDb.map((p) => ({ id: p.id, numero: p.numero, cantidadBandejas: p.cantidadBandejas }));

  const variedadOrigen = pallet.lineas[0]?.variedad ?? pallet.lineasSeparacion[0]?.variedad ?? pallet.lineasFruta[0]?.variedad ?? "";
  const tipoProductoOrigen =
    pallet.origen === "DESCARTE_CAMPO"
      ? "Descarte Campo"
      : (pallet.lineas[0]?.tipoProducto ?? pallet.lineasSeparacion[0]?.tipoProducto ?? "Descarte Planta");
  const fechaCosechaOrigen = (pallet.lineas[0]?.fechaCosecha ?? pallet.lineasSeparacion[0]?.fechaCosecha ?? pallet.createdAt)
    .toISOString()
    .slice(0, 10);

  return (
    <div>
      <Link
        href={`/acopio/tarjas-industrial/${id}`}
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        Volver al detalle de {pallet.numero}
      </Link>
      <PageHeader
        titulo={`Separar tarja ${pallet.numero}`}
        descripcion="Divide esta tarja en varias tarjas nuevas, conservando la original como registro histórico."
      />
      <SeparacionTarjaForm
        palletOrigen={{
          id: pallet.id,
          numero: pallet.numero,
          origen: pallet.origen,
          variedad: variedadOrigen,
          tipoProducto: tipoProductoOrigen,
          fechaCosecha: fechaCosechaOrigen,
          cantidadBandejas: pallet.cantidadBandejas,
          pesoNetoKg: Number(pallet.pesoNetoKg),
          tarjaNumero: pallet.tarja?.numero ?? null,
        }}
        tiposBandeja={tiposBandeja}
        tiposPallet={tiposPallet}
        palletsAbiertos={palletsAbiertos}
      />
    </div>
  );
}
