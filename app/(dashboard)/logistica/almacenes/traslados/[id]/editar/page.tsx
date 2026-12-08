import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { prisma } from "@/lib/db/prisma";
import { calcularStockAlmacen, calcularStockPorLote, type FilaStockAlmacen } from "@/lib/stock-almacen";
import { TrasladoAlmacenForm } from "../../nuevo/traslado-almacen-form";
import type { TrasladoAlmacenInput } from "@/lib/validations/almacen";

export default async function EditarTrasladoAlmacenPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const [traslado, almacenes] = await Promise.all([
    prisma.trasladoAlmacen.findUnique({ where: { id }, include: { items: { include: { sku: true, proveedor: true } } } }),
    prisma.almacen.findMany({ where: { activo: true }, orderBy: { nombre: "asc" } }),
  ]);
  if (!traslado) notFound();

  const stocks = await Promise.all(almacenes.map((a) => calcularStockAlmacen(a.id)));
  const stockPorAlmacen: Record<string, FilaStockAlmacen[]> = {};
  almacenes.forEach((a, i) => {
    stockPorAlmacen[a.id] = stocks[i];
  });

  // El origen de este traslado ya tiene descontada su propia cantidad; para
  // que el formulario muestre "disponible" como si este traslado ya
  // estuviera reversado (que es justo lo que hace el servidor al guardar),
  // se le suma de vuelta cada línea (creando la fila si el stock quedó en 0
  // y por eso no aparecía).
  const filasOrigen = [...(stockPorAlmacen[traslado.almacenOrigenId] ?? [])];
  for (const item of traslado.items) {
    const idx = filasOrigen.findIndex((f) => f.skuId === item.skuId);
    if (idx >= 0) {
      filasOrigen[idx] = { ...filasOrigen[idx], cantidad: filasOrigen[idx].cantidad + Number(item.cantidad) };
    } else {
      filasOrigen.push({
        skuId: item.skuId,
        codigo: item.sku.codigo,
        descripcion: item.sku.descripcion,
        unidadMedida: item.unidadMedida,
        cantidad: Number(item.cantidad),
        precioUnitarioPonderado: Number(item.costoUnitario),
        requiereLote: item.sku.requiereLote,
      });
    }
  }
  stockPorAlmacen[traslado.almacenOrigenId] = filasOrigen;

  // Igual que en el alta: los almacenes de Agroquímicos y Fertilizantes
  // exigen lote para todo, cualquier otro solo para el SKU con
  // Sku.requiereLote; el lote que este mismo traslado ya usó debe seguir
  // ofreciéndose como opción (se le suma de vuelta su propia cantidad,
  // mismo criterio que arriba con el stock total).
  const lotesPorAlmacen: Record<string, Record<string, Awaited<ReturnType<typeof calcularStockPorLote>>>> = {};
  for (const a of almacenes) {
    const categoriaExigeLote = a.categoriaGeneral === "PESTICIDAS" || a.categoriaGeneral === "FERTILIZANTES";
    const skuIds = (stockPorAlmacen[a.id] ?? []).filter((s) => categoriaExigeLote || s.requiereLote).map((s) => s.skuId);
    if (skuIds.length === 0) continue;
    const lotesPorSku = await Promise.all(skuIds.map((skuId) => calcularStockPorLote(a.id, skuId)));
    const porSku = Object.fromEntries(skuIds.map((skuId, i) => [skuId, lotesPorSku[i]]));
    if (a.id === traslado.almacenOrigenId) {
      for (const item of traslado.items) {
        if (!item.lote) continue;
        const lotes = porSku[item.skuId] ?? [];
        const idx = lotes.findIndex((l) => l.lote === item.lote && l.proveedorId === item.proveedorId);
        if (idx >= 0) {
          lotes[idx] = { ...lotes[idx], cantidad: lotes[idx].cantidad + Number(item.cantidad) };
        } else {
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
        porSku[item.skuId] = lotes;
      }
    }
    lotesPorAlmacen[a.id] = porSku;
  }

  const valoresIniciales: TrasladoAlmacenInput = {
    fecha: traslado.fecha.toISOString().slice(0, 10) as unknown as Date,
    hora: traslado.hora ?? "",
    almacenOrigenId: traslado.almacenOrigenId,
    almacenDestinoId: traslado.almacenDestinoId,
    guiaRemision: traslado.guiaRemision ?? "",
    guiaRemisionArchivo: traslado.guiaRemisionArchivo ?? "",
    observaciones: traslado.observaciones ?? "",
    items: traslado.items.map((item) => ({
      skuId: item.skuId,
      cantidad: Number(item.cantidad),
      unidadMedida: item.unidadMedida,
      lote: item.lote ?? "",
      proveedorId: item.proveedorId ?? "",
      fechaProduccion: item.fechaProduccion ? (item.fechaProduccion.toISOString().slice(0, 10) as unknown as Date) : undefined,
      fechaVencimiento: item.fechaVencimiento ? (item.fechaVencimiento.toISOString().slice(0, 10) as unknown as Date) : undefined,
    })),
  };

  return (
    <div>
      <PageHeader
        titulo={`Editar traslado ${traslado.numero}`}
        descripcion="Modifica los datos de este traslado. El stock de ambos almacenes se recalcula al guardar."
      />
      <TrasladoAlmacenForm
        almacenes={almacenes.map((a) => ({ id: a.id, codigo: a.codigo, nombre: a.nombre, categoriaGeneral: a.categoriaGeneral }))}
        stockPorAlmacen={stockPorAlmacen}
        lotesPorAlmacen={lotesPorAlmacen}
        edicion={{ id: traslado.id, fechaRegistro: traslado.createdAt.toISOString().slice(0, 10), valoresIniciales }}
      />
    </div>
  );
}
