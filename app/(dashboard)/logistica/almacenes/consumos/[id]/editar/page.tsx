import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { prisma } from "@/lib/db/prisma";
import { calcularStockAlmacen, calcularStockPorLote, almacenPermitidoParaConsumo, type FilaStockAlmacen } from "@/lib/stock-almacen";
import { nombreCompletoRetirador, nombreAbreviadoRetirador } from "@/lib/utils";
import { obtenerCamposCostosAgrupados } from "@/lib/listas";
import { ConsumoAlmacenForm } from "../../nuevo/consumo-almacen-form";
import type { ConsumoAlmacenInput } from "@/lib/validations/almacen";

export default async function EditarConsumoAlmacenPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const [consumo, almacenesActivos, retiradores, vehiculos, camposCostos] = await Promise.all([
    prisma.consumoAlmacen.findUnique({
      where: { id },
      include: { items: { include: { sku: true, proveedor: true } }, sustentos: { orderBy: { numero: "asc" } } },
    }),
    prisma.almacen.findMany({ where: { activo: true }, orderBy: { nombre: "asc" } }),
    prisma.retiradorAutorizado.findMany({
      where: { activo: true },
      include: { almacenesPermitidos: true },
      orderBy: { apellidoPaterno: "asc" },
    }),
    prisma.vehiculo.findMany({ where: { activo: true }, orderBy: { placa: "asc" } }),
    obtenerCamposCostosAgrupados(),
  ]);
  if (!consumo) notFound();
  // Entre los almacenes de Empaques, solo Producción se puede usar para
  // consumos — ver almacenPermitidoParaConsumo.
  const almacenes = almacenesActivos.filter(almacenPermitidoParaConsumo);

  const stocks = await Promise.all(almacenes.map((a) => calcularStockAlmacen(a.id)));
  const stockPorAlmacen: Record<string, FilaStockAlmacen[]> = {};
  almacenes.forEach((a, i) => {
    stockPorAlmacen[a.id] = stocks[i];
  });

  // En un almacén de Combustible solo se puede consumir SKU de subfamilia
  // "Combustibles" — mismo filtro que en consumos/nuevo/page.tsx.
  const almacenesCombustible = almacenes.filter((a) => a.categoriaGeneral === "COMBUSTIBLE");
  const skuIdsEnAlmacenesCombustible = [...new Set(almacenesCombustible.flatMap((a) => stockPorAlmacen[a.id]?.map((s) => s.skuId) ?? []))];
  if (skuIdsEnAlmacenesCombustible.length > 0) {
    const skusCombustible = await prisma.sku.findMany({
      where: { id: { in: skuIdsEnAlmacenesCombustible }, subfamilia: "Combustibles" },
      select: { id: true },
    });
    const skuIdsCombustible = new Set(skusCombustible.map((s) => s.id));
    for (const a of almacenesCombustible) {
      stockPorAlmacen[a.id] = (stockPorAlmacen[a.id] ?? []).filter((s) => skuIdsCombustible.has(s.skuId));
    }
  }

  // Un consumo ya puede tener líneas de más de un almacén (si vino de
  // atender Solicitudes de Despacho repartidas entre varios) — se le
  // devuelve a CADA almacén usado lo que este mismo consumo ya le había
  // restado, para que "disponible" refleje el mundo sin este consumo (el
  // servidor lo reversa de verdad al guardar).
  const almacenIdsDelConsumo = [...new Set(consumo.items.map((item) => item.almacenOrigenId))];
  for (const almacenId of almacenIdsDelConsumo) {
    const filas = [...(stockPorAlmacen[almacenId] ?? [])];
    for (const item of consumo.items) {
      if (item.almacenOrigenId !== almacenId) continue;
      const idx = filas.findIndex((f) => f.skuId === item.skuId);
      if (idx >= 0) {
        filas[idx] = { ...filas[idx], cantidad: filas[idx].cantidad + Number(item.cantidad) };
      } else {
        filas.push({
          skuId: item.skuId,
          codigo: item.sku.codigo,
          descripcion: item.sku.descripcion,
          unidadMedida: item.unidadMedida,
          cantidad: Number(item.cantidad),
          precioUnitarioPonderado: Number(item.precioUnitarioPonderado),
          requiereLote: item.sku.requiereLote,
        });
      }
    }
    stockPorAlmacen[almacenId] = filas;
  }

  // Igual que con el stock agregado: se le devuelve a cada lote, en cada
  // almacén de Agroquímicos/Fertilizantes usado (o cualquier otro, para el
  // SKU puntual que tenga Sku.requiereLote — ver mismo criterio en
  // consumos/nuevo/page.tsx), lo que este consumo ya le había restado.
  const lotesPorAlmacen: Record<string, Record<string, Awaited<ReturnType<typeof calcularStockPorLote>>>> = {};
  for (const almacenId of almacenIdsDelConsumo) {
    const almacen = almacenes.find((a) => a.id === almacenId);
    const categoriaExigeLote = almacen?.categoriaGeneral === "PESTICIDAS" || almacen?.categoriaGeneral === "FERTILIZANTES";
    const skuIds = [
      ...new Set(
        (stockPorAlmacen[almacenId] ?? [])
          .filter((f) => categoriaExigeLote || f.requiereLote)
          .map((f) => f.skuId)
      ),
    ];
    if (skuIds.length === 0) continue;
    const lotesPorSku = await Promise.all(skuIds.map((skuId) => calcularStockPorLote(almacenId, skuId)));
    const mapa: Record<string, Awaited<ReturnType<typeof calcularStockPorLote>>> = {};
    skuIds.forEach((skuId, i) => {
      mapa[skuId] = lotesPorSku[i];
    });
    for (const item of consumo.items) {
      if (item.almacenOrigenId !== almacenId || !item.lote) continue;
      const lotes = mapa[item.skuId];
      if (!lotes) continue;
      const lote = lotes.find((l) => l.lote === item.lote && l.proveedorId === item.proveedorId);
      if (lote) lote.cantidad += Number(item.cantidad);
      else
        lotes.push({
          lote: item.lote,
          proveedorId: item.proveedorId,
          proveedorNombre: item.proveedor?.razonSocial ?? null,
          fechaProduccion: item.fechaProduccion,
          fechaVencimiento: item.fechaVencimiento,
          cantidad: Number(item.cantidad),
          unidadMedida: item.unidadMedida,
        });
    }
    lotesPorAlmacen[almacenId] = mapa;
  }

  const valoresIniciales: ConsumoAlmacenInput = {
    fecha: consumo.fecha.toISOString().slice(0, 10) as unknown as Date,
    fechaContabilizacion: consumo.fechaContabilizacion.toISOString().slice(0, 10) as unknown as Date,
    horaRetiro: consumo.horaRetiro ?? "",
    retiradoPor: consumo.retiradoPor ?? "",
    retiradoPorDni: consumo.retiradoPorDni ?? "",
    retiradoPorArea: consumo.retiradoPorArea ?? "",
    vehiculoPlaca: consumo.vehiculoPlaca ?? "",
    horometroKilometraje: consumo.horometroKilometraje ? Number(consumo.horometroKilometraje) : undefined,
    firmaArchivo: consumo.firmaArchivo ?? "",
    fotoEvidenciaArchivo: consumo.fotoEvidenciaArchivo ?? "",
    sustentos: [],
    observaciones: consumo.observaciones ?? "",
    items: consumo.items.map((item) => ({
      almacenOrigenId: item.almacenOrigenId,
      skuId: item.skuId,
      cantidad: Number(item.cantidad),
      unidadMedida: item.unidadMedida,
      lote: item.lote ?? "",
      proveedorId: item.proveedorId ?? "",
      fechaProduccion: item.fechaProduccion ? (item.fechaProduccion.toISOString().slice(0, 10) as unknown as Date) : undefined,
      fechaVencimiento: item.fechaVencimiento ? (item.fechaVencimiento.toISOString().slice(0, 10) as unknown as Date) : undefined,
      solicitudDespachoItemId: item.solicitudDespachoItemId ?? "",
      campo: item.campo ?? "",
    })),
  };

  return (
    <div>
      <PageHeader
        titulo={`Editar consumo ${consumo.numero}`}
        descripcion="Modifica los datos de este consumo. El stock del almacén se recalcula al guardar."
      />
      <ConsumoAlmacenForm
        almacenes={almacenes.map((a) => ({ id: a.id, codigo: a.codigo, nombre: a.nombre, categoriaGeneral: a.categoriaGeneral }))}
        stockPorAlmacen={stockPorAlmacen}
        lotesPorAlmacen={lotesPorAlmacen}
        camposCostos={camposCostos}
        retiradores={retiradores.map((r) => ({
          id: r.id,
          nombreCompleto: nombreCompletoRetirador(r),
          nombreAbreviado: nombreAbreviadoRetirador(r),
          dni: r.dni,
          area: r.area,
          almacenesIds: r.almacenesPermitidos.map((p) => p.almacenId),
        }))}
        vehiculos={vehiculos.map((v) => ({
          id: v.id,
          placa: v.placa,
          codigoEquipo: v.codigoEquipo,
          descripcion: v.descripcion,
        }))}
        solicitudesDespachoInicial={[]}
        sustentosExistentes={consumo.sustentos.map((s) => ({ id: s.id, numero: s.numero, nombreArchivo: s.nombreArchivo }))}
        edicion={{ id: consumo.id, valoresIniciales }}
      />
    </div>
  );
}
