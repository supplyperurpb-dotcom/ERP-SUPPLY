import { PageHeader } from "@/components/shared/page-header";
import { prisma } from "@/lib/db/prisma";
import { calcularStockAlmacen, calcularStockPorLoteBatch, type LoteStock } from "@/lib/stock-almacen";
import { siguienteNumero } from "@/lib/utils";
import { TrasladoAlmacenForm } from "./traslado-almacen-form";

export default async function NuevoTrasladoAlmacenPage({
  searchParams,
}: {
  searchParams: Promise<{ almacenId?: string }>;
}) {
  const { almacenId } = await searchParams;

  const [almacenes, existentes] = await Promise.all([
    prisma.almacen.findMany({ where: { activo: true }, orderBy: { nombre: "asc" } }),
    prisma.trasladoAlmacen.findMany({ select: { numero: true } }),
  ]);
  // Solo un adelanto: el número real se asigna recién al guardar (ver
  // crearTrasladoAlmacenAction) — mismo criterio que OC/Solped.
  const numeroTentativo = siguienteNumero(existentes.map((t) => t.numero), "TA-");

  const stocks = await Promise.all(almacenes.map((a) => calcularStockAlmacen(a.id)));
  const stockPorAlmacen: Record<string, Awaited<ReturnType<typeof calcularStockAlmacen>>> = {};
  almacenes.forEach((a, i) => {
    stockPorAlmacen[a.id] = stocks[i];
  });

  // Se pide el desglose por lote de TODO sku con stock, sin filtrar por si
  // lo EXIGE (Sku.requiereLote, o almacén Pesticidas/Fertilizantes) —
  // pedido explícito, 2026-12-18, mismo caso corregido en
  // consumos/nuevo/page.tsx: un ingreso puede anotar lote opcionalmente en
  // un sku que no lo exige.
  const lotesPorAlmacen: Record<string, Record<string, LoteStock[]>> = {};
  for (const a of almacenes) {
    const skuIds = (stockPorAlmacen[a.id] ?? []).map((s) => s.skuId);
    if (skuIds.length === 0) continue;
    const mapaLotes = await calcularStockPorLoteBatch(a.id, skuIds);
    lotesPorAlmacen[a.id] = Object.fromEntries(skuIds.map((skuId) => [skuId, mapaLotes.get(skuId) ?? []]));
  }

  return (
    <div>
      <PageHeader
        titulo={`Nuevo traslado entre almacenes — ${numeroTentativo}`}
        descripcion="Mueve stock propio de un almacén a otro. Solo se pueden trasladar productos con stock disponible en el almacén de origen elegido; se valoriza con su precio unitario ponderado del día del traslado."
      />
      <TrasladoAlmacenForm
        almacenes={almacenes.map((a) => ({ id: a.id, codigo: a.codigo, nombre: a.nombre, categoriaGeneral: a.categoriaGeneral }))}
        stockPorAlmacen={stockPorAlmacen}
        lotesPorAlmacen={lotesPorAlmacen}
        almacenOrigenIdInicial={almacenId}
      />
    </div>
  );
}
