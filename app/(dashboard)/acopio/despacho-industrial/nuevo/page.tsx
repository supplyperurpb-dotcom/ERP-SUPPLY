import Link from "next/link";
import { Download } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { prisma } from "@/lib/db/prisma";
import { DespachoIndustrialForm } from "./despacho-industrial-form";

export default async function NuevoDespachoIndustrialPage() {
  const [tarjasDb, camionesDb, conductoresDb] = await Promise.all([
    // Solo pallets CERRADOS pueden salir en un despacho (ver mismo
    // criterio en acopio/despacho/nuevo/page.tsx).
    prisma.tarjaIndustrial.findMany({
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
    }),
    prisma.camion.findMany({ where: { activo: true }, orderBy: { placa: "asc" } }),
    prisma.conductor.findMany({ where: { activo: true }, orderBy: { nombre: "asc" } }),
  ]);

  // Se mapea a un objeto plano: pesoNetoKg/pesoBrutoTotalKg son Decimal y
  // no se pueden pasar tal cual a un Client Component (ver lib/utils.ts).
  // La variedad no vive en el pallet en sí — sale de sus líneas (un pallet
  // Industrial es 100% de un solo origen, nunca mezclado, ver comentario
  // en PalletIndustrial.origen), mismo criterio de "valores distintos
  // separados por coma" que ya usa acopio/tarjas-industrial/page.tsx.
  const tarjasDisponibles = tarjasDb.map((t) => {
    const variedad = [
      ...new Set([
        ...t.pallet.lineas.map((l) => l.variedad),
        ...t.pallet.lineasFruta.map((l) => l.variedad),
        ...t.pallet.lineasSeparacion.map((l) => l.variedad),
      ]),
    ].join(", ");
    return {
      id: t.id,
      numero: t.numero,
      palletNumero: t.pallet.numero,
      variedad,
      cantidadBandejas: t.pallet.cantidadBandejas,
      pesoNetoKg: Number(t.pallet.pesoNetoKg),
      pesoBrutoKg: Number(t.pallet.pesoBrutoTotalKg),
    };
  });
  const camiones = camionesDb.map((c) => ({ id: c.id, placa: c.placa, tipo: c.tipo }));
  const conductores = conductoresDb.map((c) => ({ id: c.id, nombre: c.nombre }));

  return (
    <div>
      <PageHeader
        titulo="Nuevo despacho Industrial"
        descripcion="Selecciona las tarjas (pallets Industrial) que salen en este despacho. Una vez despachadas, ya no aparecerán disponibles para un despacho futuro."
        acciones={
          <Button variant="outline" asChild>
            <Link href="/api/excel/acopio/despacho-industrial/disponibles">
              <Download className="mr-2 h-4 w-4" />
              Exportar a Excel
            </Link>
          </Button>
        }
      />
      <DespachoIndustrialForm tarjasDisponibles={tarjasDisponibles} camiones={camiones} conductores={conductores} />
    </div>
  );
}
