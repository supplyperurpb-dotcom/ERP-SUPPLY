import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { BotonAnterior } from "@/components/shared/boton-anterior";
import { EliminarMovimientoButton } from "@/components/shared/eliminar-movimiento-button";
import { prisma } from "@/lib/db/prisma";
import { formatDate } from "@/lib/utils";
import { variedadDePalletIndustrial, descripcionPackingList } from "@/lib/acopio";
import { eliminarDespachoIndustrialAction } from "@/lib/actions/despacho-industrial-actions";
import { PackingListIndustrialAcopioView } from "./packing-list-industrial-acopio-view";

export default async function DespachoIndustrialDetallePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const [despacho, bandejaBlanca] = await Promise.all([
    prisma.despachoIndustrial.findUnique({
      where: { id },
      include: {
        tarjas: { include: { pallet: { include: { lineas: true, lineasFruta: true } } }, orderBy: { numero: "asc" } },
      },
    }),
    prisma.tipoBandeja.findFirst({ where: { nombre: "BANDEJA PLÁSTICA BLANCA" } }),
  ]);
  if (!despacho) notFound();

  const registradoPor = despacho.creadoPorId
    ? await prisma.usuario.findUnique({ where: { id: despacho.creadoPorId }, select: { nombres: true, apellidos: true } })
    : null;

  const totalBandejas = despacho.tarjas.reduce((acc, t) => acc + t.pallet.cantidadBandejas, 0);
  const pesoNetoIngresoTotalKg = despacho.tarjas.reduce((acc, t) => acc + Number(t.pallet.pesoNetoKg), 0);
  const pesoNetoVentaTotalKg = despacho.tarjas.reduce((acc, t) => acc + Number(t.pesoNetoVentaKg ?? 0), 0);

  return (
    <div>
      <PageHeader
        titulo={`Packing List Industrial Acopio ${despacho.numero}`}
        descripcion={`Resumen del despacho Industrial · ${formatDate(despacho.fechaDespacho)}${despacho.horaDespacho ? ` ${despacho.horaDespacho}` : ""}`}
        acciones={
          <>
            <BotonAnterior />
            {despacho.estado === "BORRADOR" && (
              <EliminarMovimientoButton
                id={despacho.id}
                numero={despacho.numero}
                etiqueta="el despacho industrial"
                accion={eliminarDespachoIndustrialAction}
                redirectTo="/acopio/despacho-industrial"
              />
            )}
          </>
        }
      />
      <PackingListIndustrialAcopioView
        despacho={{
          id: despacho.id,
          numero: despacho.numero,
          placaCamion: despacho.placaCamion,
          conductor: despacho.conductor,
          estado: despacho.estado,
          numeroGuiaRemision: despacho.numeroGuiaRemision,
          guiaRemisionArchivo: despacho.guiaRemisionArchivo,
          registradoPor: registradoPor ? `${registradoPor.nombres} ${registradoPor.apellidos}` : "—",
        }}
        tarjas={despacho.tarjas.map((t) => ({
          id: t.id,
          descripcion: descripcionPackingList(t.pallet.cantidadBandejas, variedadDePalletIndustrial(t.pallet), t.numero),
          pesoNetoIngresoKg: Number(t.pallet.pesoNetoKg),
          cantidadBandejasVenta: t.cantidadBandejasVenta,
          pesoBrutoVentaKg: t.pesoBrutoVentaKg !== null ? Number(t.pesoBrutoVentaKg) : null,
          pesoNetoVentaKg: t.pesoNetoVentaKg !== null ? Number(t.pesoNetoVentaKg) : null,
        }))}
        totalBandejas={totalBandejas}
        pesoNetoIngresoTotalKg={pesoNetoIngresoTotalKg}
        pesoNetoVentaTotalKg={pesoNetoVentaTotalKg}
        pesoTaraBandejaBlancaKg={bandejaBlanca ? Number(bandejaBlanca.pesoTaraKg) : 0}
      />
    </div>
  );
}
