import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { ROLES, type RolNombre } from "@/lib/auth/constants";
import { obtenerCamposCostosAgrupados, separarCampoModulo } from "@/lib/listas";

// Pertenece al área Almacén en sí misma (sin el atajo de ADMIN) — no es
// un rol, es la Gerencia/Área del usuario (mismo organigrama que Solped,
// ver AREAS_SOLPED en lib/constants/compras.ts). Se usa donde el permiso
// de Almacén debe bloquear incluso a quien lo tenga, como "no puede
// eliminar una Solicitud de Despacho" (ver solicitudes-despacho-table.tsx),
// algo que ADMIN sí puede seguir haciendo.
export function esDeAreaAlmacen(usuario: { area: string | null; areaDetalle: string | null }): boolean {
  return usuario.area === "SUPPLY_CHAIN" && usuario.areaDetalle === "ALMACEN";
}

// Quien atiende Solicitudes de Despacho: ve la bandeja completa (en vez
// de solo lo que generó) y los controles para atenderlas — ver
// solicitudes-despacho/page.tsx. ADMIN siempre lo cumple, como con
// cualquier otro permiso del sistema (igual que esComprador en
// lib/compras.ts).
export function esAlmacen(usuario: { roles: RolNombre[]; area: string | null; areaDetalle: string | null }): boolean {
  return usuario.roles.includes(ROLES.ADMIN) || esDeAreaAlmacen(usuario);
}

// Todas las funciones aceptan opcionalmente un cliente de Prisma distinto
// al singleton (típicamente `tx` dentro de un prisma.$transaction) — se usa
// al editar un ingreso/traslado/consumo: primero se borran sus filas
// viejas y LUEGO se valida/recalcula con estas funciones usando ese mismo
// `tx`, para que "vean" el mundo sin el documento viejo dentro de la misma
// transacción (una lectura con el cliente normal no vería ese borrado
// todavía sin commitear).
type Db = PrismaClient | Prisma.TransactionClient;

export type FilaStockAlmacen = {
  skuId: string;
  codigo: string;
  descripcion: string;
  unidadMedida: string;
  cantidad: number;
  /** Costo unitario ponderado en DÓLARES (valor neto de inventario / cantidad neta). */
  precioUnitarioPonderado: number | null;
  /** Del catálogo de SKU (Sku.requiereLote): exige lote/fecha de producción/
   * vencimiento en consumos/traslados aunque el almacén no sea de categoría
   * PESTICIDAS/FERTILIZANTES (esas categorías ya exigen lote para TODO lo
   * que tengan, sin importar este campo — ver filaRequiereLote en
   * consumo-almacen-form.tsx). */
  requiereLote: boolean;
};

type CostoSku = { cantidad: number; precioUnitarioPonderado: number | null };

// Stock + costo unitario ponderado de TODOS los sku de un almacén, en una
// sola pasada (usado tanto para el reporte de stock como para validar y
// costear traslados/consumos, evitando recalcular por cada línea).
//
// Cantidad = INGRESO + TRANSFERENCIA (como destino) - SALIDA - TRANSFERENCIA
// (como origen), leído de MovimientoStock (única fuente de verdad del
// stock).
//
// Valor neto = ingresos + traslados recibidos (con el costo que traían del
// almacén de origen, ver TrasladoAlmacenItem.costoUnitario) + devoluciones
// - consumos - traslados enviados. Dividido entre la cantidad da el costo
// unitario ponderado de lo que queda — no solo un promedio histórico de
// ingresos, porque eso ignoraría el valor que entra o sale por traslados y
// devoluciones.
//
// `fechaCorte`, si se pasa, limita TODOS los movimientos considerados a
// `fecha <= fechaCorte` — tanto los que forman la cantidad como los que
// forman el valor neto. Esto da el costo ponderado TAL COMO ERA en esa
// fecha (una "foto" histórica), no el actual: si el 1 de noviembre el
// ponderado era 10 USD y entre el 2 y el 4 entraron más ingresos a otro
// precio que lo subieron a 10.5, una operación fechada el 1 de noviembre
// debe costearse a 10, sin importar cuándo se registre en el sistema. Sin
// `fechaCorte` (el default) se usan TODOS los movimientos sin límite de
// fecha, es decir el ponderado actual/de hoy — correcto para el stock
// disponible (siempre se valida contra el total físico de ahora) y para
// el reporte de stock.
async function mapaCostosAlmacen(almacenId: string, db: Db = prisma, fechaCorte?: Date): Promise<Map<string, CostoSku>> {
  const corte = fechaCorte ? { lte: fechaCorte } : undefined;
  const [entradas, salidas, ingresos, trasladosEntrantes, trasladosSalientes, consumos, devoluciones] = await Promise.all([
    db.movimientoStock.groupBy({
      by: ["skuId"],
      where: { almacenDestinoId: almacenId, tipo: { in: ["INGRESO", "TRANSFERENCIA"] }, ...(corte && { fecha: corte }) },
      _sum: { cantidad: true },
    }),
    db.movimientoStock.groupBy({
      by: ["skuId"],
      where: { almacenOrigenId: almacenId, tipo: { in: ["SALIDA", "TRANSFERENCIA"] }, ...(corte && { fecha: corte }) },
      _sum: { cantidad: true },
    }),
    db.ingresoAlmacenItem.findMany({
      where: { ingresoAlmacen: { almacenId, ...(corte && { fecha: corte }) } },
      select: { skuId: true, subtotalUsd: true, fleteAsignadoUsd: true },
    }),
    db.trasladoAlmacenItem.findMany({
      where: { trasladoAlmacen: { almacenDestinoId: almacenId, ...(corte && { fecha: corte }) } },
      select: { skuId: true, valorTotal: true, fleteAsignadoUsd: true },
    }),
    db.trasladoAlmacenItem.findMany({
      where: { trasladoAlmacen: { almacenOrigenId: almacenId, ...(corte && { fecha: corte }) } },
      select: { skuId: true, valorTotal: true },
    }),
    db.consumoAlmacenItem.findMany({
      where: { almacenOrigenId: almacenId, ...(corte && { consumoAlmacen: { fecha: corte } }) },
      select: { skuId: true, valorConsumido: true },
    }),
    db.devolucionAlmacenItem.findMany({
      where: { devolucionAlmacen: { almacenId, ...(corte && { fecha: corte }) } },
      select: { skuId: true, subtotal: true },
    }),
  ]);

  const cantidadPorSku = new Map<string, number>();
  for (const fila of entradas) {
    cantidadPorSku.set(fila.skuId, (cantidadPorSku.get(fila.skuId) ?? 0) + Number(fila._sum.cantidad ?? 0));
  }
  for (const fila of salidas) {
    cantidadPorSku.set(fila.skuId, (cantidadPorSku.get(fila.skuId) ?? 0) - Number(fila._sum.cantidad ?? 0));
  }

  const valorPorSku = new Map<string, number>();
  const sumarValor = (skuId: string, valor: number) => valorPorSku.set(skuId, (valorPorSku.get(skuId) ?? 0) + valor);
  // Todo el valor se acumula en DÓLARES (moneda base del costeo): los
  // ingresos pueden registrarse en Soles o Dólares (ver
  // IngresoAlmacen.moneda), así que se usan sus columnas *Usd, ya
  // convertidas, para que un mismo producto no mezcle monedas entre
  // distintos ingresos. El flete se suma al costo del producto: es costo de
  // traerlo hasta este almacén. El flete de un consumo (salida) NO se resta
  // aquí — el consumo ya no registra flete, ver ConsumoAlmacenItem.
  for (const i of ingresos) sumarValor(i.skuId, Number(i.subtotalUsd) + Number(i.fleteAsignadoUsd));
  for (const t of trasladosEntrantes) sumarValor(t.skuId, Number(t.valorTotal) + Number(t.fleteAsignadoUsd));
  for (const t of trasladosSalientes) sumarValor(t.skuId, -Number(t.valorTotal));
  for (const c of consumos) sumarValor(c.skuId, -Number(c.valorConsumido));
  // Una devolución entra como un ingreso más: ya está en Dólares (ver
  // DevolucionAlmacenItem.subtotal), así que se suma directo.
  for (const d of devoluciones) sumarValor(d.skuId, Number(d.subtotal));

  const skuIds = new Set([...cantidadPorSku.keys(), ...valorPorSku.keys()]);
  const mapa = new Map<string, CostoSku>();
  for (const skuId of skuIds) {
    const cantidad = cantidadPorSku.get(skuId) ?? 0;
    const valorNeto = valorPorSku.get(skuId) ?? 0;
    mapa.set(skuId, {
      cantidad,
      precioUnitarioPonderado: cantidad > 0 ? valorNeto / cantidad : null,
    });
  }
  return mapa;
}

export async function calcularStockAlmacen(almacenId: string, db: Db = prisma): Promise<FilaStockAlmacen[]> {
  const costos = await mapaCostosAlmacen(almacenId, db);
  const skuIds = Array.from(costos.keys());
  if (skuIds.length === 0) return [];

  const skus = await db.sku.findMany({
    where: { id: { in: skuIds } },
    select: { id: true, codigo: true, descripcion: true, unidadMedida: true, requiereLote: true },
  });

  return skus
    .map((sku) => {
      const costo = costos.get(sku.id)!;
      const cantidad = Math.round(costo.cantidad * 1000) / 1000;
      return {
        skuId: sku.id,
        codigo: sku.codigo,
        descripcion: sku.descripcion,
        unidadMedida: sku.unidadMedida,
        cantidad,
        precioUnitarioPonderado:
          costo.precioUnitarioPonderado !== null ? Math.round(costo.precioUnitarioPonderado * 10000) / 10000 : null,
        requiereLote: sku.requiereLote,
      };
    })
    .filter((fila) => fila.cantidad !== 0)
    .sort((a, b) => a.codigo.localeCompare(b.codigo));
}

// Stock sumado de TODOS los almacenes activos, por SKU — para la Solicitud
// de Despacho, donde quien pide no elige almacén (eso lo decide Almacén al
// atenderla): solo necesita ver si el producto tiene stock en algún lado.
export async function calcularStockTotal(db: Db = prisma): Promise<FilaStockAlmacen[]> {
  const almacenes = await db.almacen.findMany({ where: { activo: true }, select: { id: true } });
  const listas = await Promise.all(almacenes.map((a) => calcularStockAlmacen(a.id, db)));

  const porSku = new Map<string, FilaStockAlmacen>();
  for (const lista of listas) {
    for (const fila of lista) {
      const existente = porSku.get(fila.skuId);
      if (existente) {
        existente.cantidad = Math.round((existente.cantidad + fila.cantidad) * 1000) / 1000;
      } else {
        porSku.set(fila.skuId, { ...fila });
      }
    }
  }

  return [...porSku.values()].sort((a, b) => a.codigo.localeCompare(b.codigo));
}

// Stock disponible + costo unitario ponderado de un conjunto de sku en un
// almacén, en una sola consulta — usado por traslados y consumos para
// validar cantidades y costear las líneas sin recalcular por cada una.
export async function costosParaValidacion(almacenId: string, db: Db = prisma): Promise<Map<string, CostoSku>> {
  return mapaCostosAlmacen(almacenId, db);
}

// Variantes de una sola línea, para el resto del código que no necesita el
// mapa completo.
export async function stockDisponible(almacenId: string, skuId: string, db: Db = prisma): Promise<number> {
  const mapa = await mapaCostosAlmacen(almacenId, db);
  return mapa.get(skuId)?.cantidad ?? 0;
}

export async function precioUnitarioPonderado(almacenId: string, skuId: string, db: Db = prisma): Promise<number | null> {
  const mapa = await mapaCostosAlmacen(almacenId, db);
  return mapa.get(skuId)?.precioUnitarioPonderado ?? null;
}

// Ponderado GLOBAL por SKU, sumando cantidad y valor de TODOS los
// almacenes activos — usado solo por la valorización referencial de
// Solicitud de Pedido (ver precioPonderadoOriginal en
// SolicitudPedidoItem), que no se ata a un almacén puntual como sí lo
// hace Traslado/Consumo/Devolución. A diferencia de calcularStockTotal
// (que solo suma cantidades y se queda con el primer precio que
// encuentra), acá se reconstruye el valor neto de cada almacén
// (precioUnitarioPonderado * cantidad) antes de sumar, para volver a
// ponderar el precio de verdad entre todos los almacenes.
export async function mapaPrecioPonderadoGlobal(db: Db = prisma): Promise<Map<string, number>> {
  const almacenes = await db.almacen.findMany({ where: { activo: true }, select: { id: true } });
  const costosPorAlmacen = await Promise.all(almacenes.map((a) => mapaCostosAlmacen(a.id, db)));

  const cantidadPorSku = new Map<string, number>();
  const valorPorSku = new Map<string, number>();
  for (const costos of costosPorAlmacen) {
    for (const [skuId, costo] of costos) {
      cantidadPorSku.set(skuId, (cantidadPorSku.get(skuId) ?? 0) + costo.cantidad);
      if (costo.precioUnitarioPonderado !== null) {
        valorPorSku.set(skuId, (valorPorSku.get(skuId) ?? 0) + costo.precioUnitarioPonderado * costo.cantidad);
      }
    }
  }

  const mapa = new Map<string, number>();
  for (const [skuId, cantidad] of cantidadPorSku) {
    if (cantidad <= 0) continue;
    const valor = valorPorSku.get(skuId);
    if (valor === undefined) continue;
    mapa.set(skuId, valor / cantidad);
  }
  return mapa;
}

// Costo ponderado + cantidad tal como eran en `fecha` (ver el comentario de
// mapaCostosAlmacen) — usado para COSTEAR traslados, consumos y
// devoluciones con el ponderado del día de la operación, nunca el de hoy.
// La cantidad DISPONIBLE para validar que alcance el stock sigue
// viniendo de costosParaValidacion/stockDisponible (sin fechaCorte): eso
// siempre se compara contra el total físico actual, sin importar qué
// fecha se le puso a la operación.
export async function costosAFecha(almacenId: string, fecha: Date, db: Db = prisma): Promise<Map<string, CostoSku>> {
  return mapaCostosAlmacen(almacenId, db, fecha);
}

export async function precioUnitarioPonderadoAFecha(
  almacenId: string,
  skuId: string,
  fecha: Date,
  db: Db = prisma
): Promise<number | null> {
  const mapa = await mapaCostosAlmacen(almacenId, db, fecha);
  return mapa.get(skuId)?.precioUnitarioPonderado ?? null;
}

// La categoría de un almacén general es la suya propia; la de un
// sub-almacén es la de su padre (un sub-almacén nunca tiene
// categoriaGeneral propia, ver el schema) — se usa para exigir que el
// origen y el destino de un traslado, o el almacén de un ingreso/consumo,
// sean de la categoría que le corresponde a cada producto.
export async function categoriaEfectivaAlmacen(
  almacen: { esGeneral: boolean; categoriaGeneral: string | null; almacenPadreId: string | null },
  db: Db = prisma
): Promise<string | null> {
  if (almacen.esGeneral) return almacen.categoriaGeneral;
  if (!almacen.almacenPadreId) return null;
  const padre = await db.almacen.findUnique({ where: { id: almacen.almacenPadreId }, select: { categoriaGeneral: true } });
  return padre?.categoriaGeneral ?? null;
}

// Entre los almacenes de categoría Empaques (hoy: Producción, Planta,
// Achirana, Tercero — ver PREFIJO_CODIGO_ALMACEN_POR_CATEGORIA en
// lib/constants/sku.ts), solo "ALMACÉN PRODUCCIÓN" puede usarse para
// CONSUMOS — pedido explícito del usuario (2026-11-12); los demás quedan
// solo para ingreso/traslado. Se identifica por su código (AEMP1), no por
// el nombre: el código es inmutable una vez creado (ver
// almacen-form-dialog.tsx, donde el campo "Código" es readOnly al editar),
// el nombre no.
export const CODIGO_ALMACEN_PRODUCCION_EMPAQUES = "AEMP1";

export function almacenPermitidoParaConsumo(almacen: { codigo: string; categoriaGeneral: string | null }): boolean {
  if (almacen.categoriaGeneral !== "EMPAQUES") return true;
  return almacen.codigo === CODIGO_ALMACEN_PRODUCCION_EMPAQUES;
}

export type StockPorAlmacen = {
  almacenId: string;
  codigo: string;
  nombre: string;
  /** null si este almacén no exige lote (no es de categoría PESTICIDAS/FERTILIZANTES). */
  lote: string | null;
  proveedorId: string | null;
  proveedorNombre: string | null;
  fechaProduccion: Date | null;
  fechaVencimiento: Date | null;
  cantidad: number;
};

// Stock de un SKU puntual, desglosado por cada almacén de la lista dada —
// usado al atender una o varias Solicitudes de Despacho, cuando se reparte
// un mismo producto entre varios almacenes (ver "Ver Productos" en
// consumo-almacen-form.tsx). El llamador decide qué almacenes son
// "elegibles" para ese SKU (de la categoría que le corresponde, ver
// categoriaAlmacenExigidaPorSku, y ya filtrados por
// almacenPermitidoParaConsumo). En un almacén que exige lote (PESTICIDAS o
// FERTILIZANTES) sale UNA FILA POR LOTE (ver calcularStockPorLote) en vez
// de una sola fila con el total del almacén — así quien atiende elige
// cantidad y lote en el mismo paso, y ese lote (con sus fechas) queda
// pegado a la línea que se agrega, sin tener que volver a elegirlo después
// en la tabla de productos.
export async function calcularStockPorAlmacenParaSku(
  skuId: string,
  almacenesElegibles: { id: string; codigo: string; nombre: string; categoriaGeneral: string | null }[],
  db: Db = prisma
): Promise<StockPorAlmacen[]> {
  // Se splittea por lote SIEMPRE que el sku tenga lotes reales en ese
  // almacén, sin condicionarlo a si el sku/almacén lo EXIGE (pedido
  // explícito, 2026-12-18, mismo caso que calcularReporteStock) — antes
  // de este fix ya se había corregido el caso de Sku.requiereLote=true en
  // un almacén que no lo exige por categoría (2026-12-11), pero seguía
  // quedando el caso de un lote anotado opcionalmente (a criterio de
  // quien registró el ingreso) en un sku que ni lo exige por catálogo ni
  // por categoría de almacén: calcularStockPorLote ya devuelve [] cuando
  // no hay ningún lote real, así que llamarlo siempre no cambia nada para
  // los sku realmente sin lote.
  const resultado: StockPorAlmacen[] = [];
  for (const almacen of almacenesElegibles) {
    const lotes = await calcularStockPorLote(almacen.id, skuId, db);
    for (const l of lotes) {
      resultado.push({
        almacenId: almacen.id,
        codigo: almacen.codigo,
        nombre: almacen.nombre,
        lote: l.lote,
        proveedorId: l.proveedorId,
        proveedorNombre: l.proveedorNombre,
        fechaProduccion: l.fechaProduccion,
        fechaVencimiento: l.fechaVencimiento,
        cantidad: l.cantidad,
      });
    }

    // Lo que no cae en ningún lote (stock cargado antes de que el sku
    // exigiera lote, etc.) sigue siendo stock real disponible: se
    // muestra aparte, nunca mezclado con las cantidades por lote de
    // arriba.
    const cantidadEnLotes = Math.round(lotes.reduce((acc, l) => acc + l.cantidad, 0) * 1000) / 1000;
    const cantidadTotal = await stockDisponible(almacen.id, skuId, db);
    const cantidadSinLote = Math.round((cantidadTotal - cantidadEnLotes) * 1000) / 1000;
    if (cantidadSinLote > 0) {
      resultado.push({
        almacenId: almacen.id,
        codigo: almacen.codigo,
        nombre: almacen.nombre,
        lote: null,
        proveedorId: null,
        proveedorNombre: null,
        fechaProduccion: null,
        fechaVencimiento: null,
        cantidad: cantidadSinLote,
      });
    }
  }
  return resultado.sort((a, b) => a.codigo.localeCompare(b.codigo) || (a.lote ?? "").localeCompare(b.lote ?? ""));
}

// ---------------------------------------------------------------------
// Ingreso a almacén desde Orden de Compra: la cantidad pendiente de
// recibir de un OrdenCompraItem es su cantidad menos la suma de
// IngresoAlmacenItem.cantidad de todos los ingresos que ya se hicieron
// contra él (no hay ingresos "rechazados/anulados" — se valida dentro de
// la transacción al crear, igual que cantidadPendiente en lib/compras.ts).
export async function cantidadPendienteIngresoOC(ordenCompraItemId: string, db: Db = prisma): Promise<number> {
  const item = await db.ordenCompraItem.findUnique({ where: { id: ordenCompraItemId } });
  // Una línea cerrada a mano (ver cerrarPosicionOrdenCompraItemAction) nunca
  // queda pendiente, sin importar cuánto le falte por recibir.
  if (!item || item.cerrado) return 0;
  const recibido = await db.ingresoAlmacenItem.aggregate({
    where: { ordenCompraItemId },
    _sum: { cantidad: true },
  });
  return Number(item.cantidad) - Number(recibido._sum.cantidad ?? 0);
}

export type ItemOcPendienteIngreso = {
  id: string; // OrdenCompraItem.id
  skuId: string;
  codigo: string;
  descripcion: string;
  unidadMedida: string;
  precioUnitario: number;
  cantidadOc: number;
  cantidadPendiente: number;
  // Del catálogo de SKU (Sku.requiereLote): exige lote/fecha de producción/
  // vencimiento en el ingreso aunque el almacén no sea de categoría
  // Pesticidas/Fertilizantes — ver validarOrigen en
  // lib/actions/ingreso-almacen-actions.ts.
  skuRequiereLote: boolean;
};

export type OrdenCompraConPendientesIngreso = {
  id: string;
  numero: string;
  moneda: string;
  proveedorId: string;
  proveedorRazonSocial: string;
  proveedorRuc: string;
  items: ItemOcPendienteIngreso[];
};

// Todas las OC APROBADAS (categoría Compra) con al menos un ítem con
// cantidad pendiente de recibir, para el buscador de "Nuevo ingreso". Un
// ítem que ya se recibió por completo (en uno o varios ingresos) deja de
// aparecer.
export async function calcularOcPendientesIngreso(db: Db = prisma): Promise<OrdenCompraConPendientesIngreso[]> {
  const ordenes = await db.ordenCompra.findMany({
    where: {
      estado: "APROBADO",
      categoria: "COMPRA",
      // Una Abierta vencida ya no admite ingresos (ver validarOrigen en
      // lib/actions/ingreso-almacen-actions.ts) — ni aparece en el
      // buscador, para no dejar elegirla y recién fallar al guardar.
      OR: [{ tipoOrden: "ESTANDAR" }, { vigenteHasta: null }, { vigenteHasta: { gte: new Date() } }],
    },
    include: { proveedor: true, items: { include: { sku: true } } },
    orderBy: { fecha: "asc" },
  });

  const itemIds = ordenes.flatMap((o) => o.items.map((i) => i.id));
  if (itemIds.length === 0) return [];

  const recibidoPorItem = await db.ingresoAlmacenItem.groupBy({
    by: ["ordenCompraItemId"],
    where: { ordenCompraItemId: { in: itemIds } },
    _sum: { cantidad: true },
  });
  const recibidoMap = new Map(recibidoPorItem.map((r) => [r.ordenCompraItemId as string, Number(r._sum.cantidad ?? 0)]));

  const resultado: OrdenCompraConPendientesIngreso[] = [];
  for (const orden of ordenes) {
    const items: ItemOcPendienteIngreso[] = [];
    for (const item of orden.items) {
      if (item.cerrado) continue;
      const cantidadOc = Number(item.cantidad);
      const recibido = recibidoMap.get(item.id) ?? 0;
      const cantidadPendiente = Math.round((cantidadOc - recibido) * 1000) / 1000;
      if (cantidadPendiente <= 0) continue;
      items.push({
        id: item.id,
        skuId: item.skuId,
        codigo: item.sku.codigo,
        descripcion: item.sku.descripcion,
        unidadMedida: item.sku.unidadMedida,
        precioUnitario: Number(item.precioUnitario),
        cantidadOc,
        cantidadPendiente,
        skuRequiereLote: item.sku.requiereLote,
      });
    }
    if (items.length === 0) continue;
    resultado.push({
      id: orden.id,
      numero: orden.numero,
      moneda: orden.moneda,
      proveedorId: orden.proveedorId,
      proveedorRazonSocial: orden.proveedor.razonSocial,
      proveedorRuc: orden.proveedor.tipoDocumento === "RUC" ? orden.proveedor.numeroDocumento : "",
      items,
    });
  }
  return resultado;
}

// ---------------------------------------------------------------------
// Stock por lote (solo tiene sentido donde el ingreso ya exige lote, ver
// almacén.categoriaGeneral === "PESTICIDAS" | "FERTILIZANTES"): cuánto queda
// de cada lote, sumando lo que entró por ingreso o traslado (recibido) y
// restando lo que ya se consumió o se trasladó (enviado) de ESE mismo
// lote. Un sub-almacén (que nunca recibe ingreso directo) solo tiene stock
// por lote si llegó por traslado — ver crearTrasladoAlmacenAction, que
// exige lote cuando el origen es de esa categoría y lo hace viajar hasta
// el ítem de traslado, igual que el costo unitario.
//
// Se agrupa por (lote, proveedor) y no solo por lote (pedido explícito,
// 2026-11-25): el mismo número de lote puede repetirse entre dos
// proveedores distintos (p. ej. 40 Kg de un proveedor y 20 Kg de otro,
// mismo lote) y deben quedar como dos filas separadas, con trazabilidad
// completa — el proveedor de un ingreso es el de su IngresoAlmacen; el de
// un traslado/consumo es el que quedó guardado en esa misma línea al
// crearla (ver crearTrasladoAlmacenAction/crearConsumoAlmacenAction, que
// lo jalan de este mismo lote elegido en el formulario).
export type LoteStock = {
  lote: string;
  proveedorId: string | null;
  proveedorNombre: string | null;
  fechaProduccion: Date | null;
  fechaVencimiento: Date | null;
  cantidad: number;
  unidadMedida: string;
};

export async function calcularStockPorLote(almacenId: string, skuId: string, db: Db = prisma): Promise<LoteStock[]> {
  const [ingresos, consumos, trasladosEntrantes, trasladosSalientes] = await Promise.all([
    db.ingresoAlmacenItem.findMany({
      where: { skuId, lote: { not: null }, ingresoAlmacen: { almacenId } },
      select: {
        lote: true,
        fechaProduccion: true,
        fechaVencimiento: true,
        cantidad: true,
        unidadMedida: true,
        ingresoAlmacen: { select: { proveedorId: true, proveedor: { select: { razonSocial: true } } } },
      },
    }),
    db.consumoAlmacenItem.findMany({
      where: { skuId, lote: { not: null }, almacenOrigenId: almacenId },
      select: { lote: true, cantidad: true, proveedorId: true },
    }),
    db.trasladoAlmacenItem.findMany({
      where: { skuId, lote: { not: null }, trasladoAlmacen: { almacenDestinoId: almacenId } },
      select: {
        lote: true,
        fechaProduccion: true,
        fechaVencimiento: true,
        cantidad: true,
        unidadMedida: true,
        proveedorId: true,
        proveedor: { select: { razonSocial: true } },
      },
    }),
    db.trasladoAlmacenItem.findMany({
      where: { skuId, lote: { not: null }, trasladoAlmacen: { almacenOrigenId: almacenId } },
      select: { lote: true, cantidad: true, proveedorId: true },
    }),
  ]);

  const porLote = new Map<string, LoteStock>();
  function clave(lote: string, proveedorId: string | null): string {
    return `${lote}::${proveedorId ?? ""}`;
  }
  function sumar(
    lote: string,
    proveedorId: string | null,
    proveedorNombre: string | null,
    cantidad: number,
    fechaProduccion: Date | null,
    fechaVencimiento: Date | null,
    unidadMedida: string
  ) {
    const k = clave(lote, proveedorId);
    const existente = porLote.get(k);
    if (existente) {
      existente.cantidad += cantidad;
    } else {
      porLote.set(k, { lote, proveedorId, proveedorNombre, fechaProduccion, fechaVencimiento, cantidad, unidadMedida });
    }
  }
  function restar(lote: string, proveedorId: string | null, cantidad: number) {
    const existente = porLote.get(clave(lote, proveedorId));
    if (existente) existente.cantidad -= cantidad;
  }

  for (const ing of ingresos) {
    sumar(
      ing.lote!,
      ing.ingresoAlmacen.proveedorId,
      ing.ingresoAlmacen.proveedor?.razonSocial ?? null,
      Number(ing.cantidad),
      ing.fechaProduccion,
      ing.fechaVencimiento,
      ing.unidadMedida
    );
  }
  for (const t of trasladosEntrantes) {
    sumar(
      t.lote!,
      t.proveedorId,
      t.proveedor?.razonSocial ?? null,
      Number(t.cantidad),
      t.fechaProduccion,
      t.fechaVencimiento,
      t.unidadMedida
    );
  }
  for (const c of consumos) {
    restar(c.lote!, c.proveedorId, Number(c.cantidad));
  }
  for (const t of trasladosSalientes) {
    restar(t.lote!, t.proveedorId, Number(t.cantidad));
  }

  return [...porLote.values()]
    .map((l) => ({ ...l, cantidad: Math.round(l.cantidad * 1000) / 1000 }))
    .filter((l) => l.cantidad > 0)
    .sort((a, b) => a.lote.localeCompare(b.lote) || (a.proveedorNombre ?? "").localeCompare(b.proveedorNombre ?? ""));
}

// Misma cuenta que calcularStockPorLote, pero para VARIOS sku de un mismo
// almacén en 4 queries en total (una por tabla, con skuId IN (...)) en
// vez de 4 por cada sku. calcularReporteStock llamaba a
// calcularStockPorLote una vez por cada sku+almacén con lote dentro de un
// for secuencial: con pocos datos no se notaba, pero con el volumen real
// (varios cientos de sku+almacén con lote, tras la carga de inventario
// inicial) esto tardaba varios MINUTOS y hacía que /logistica/inventario
// y /stock-usuarios directamente no cargaran. Lanzar esos mismos cientos
// de calcularStockPorLote en paralelo tampoco sirve: el pool de conexiones
// a Supabase es chico (ver connection_limit en DATABASE_URL) y se agota
// con los queries en pocos segundos (ver el mismo error visto antes en
// esta sesión al hacer eso con las escrituras del inventario). Acá no hay
// ese problema: siempre son 4 queries por almacén, sin importar cuántos
// sku tengan lote.
export async function calcularStockPorLoteBatch(almacenId: string, skuIds: string[], db: Db = prisma): Promise<Map<string, LoteStock[]>> {
  if (skuIds.length === 0) return new Map();

  const [ingresos, consumos, trasladosEntrantes, trasladosSalientes] = await Promise.all([
    db.ingresoAlmacenItem.findMany({
      where: { skuId: { in: skuIds }, lote: { not: null }, ingresoAlmacen: { almacenId } },
      select: {
        skuId: true,
        lote: true,
        fechaProduccion: true,
        fechaVencimiento: true,
        cantidad: true,
        unidadMedida: true,
        ingresoAlmacen: { select: { proveedorId: true, proveedor: { select: { razonSocial: true } } } },
      },
    }),
    db.consumoAlmacenItem.findMany({
      where: { skuId: { in: skuIds }, lote: { not: null }, almacenOrigenId: almacenId },
      select: { skuId: true, lote: true, cantidad: true, proveedorId: true },
    }),
    db.trasladoAlmacenItem.findMany({
      where: { skuId: { in: skuIds }, lote: { not: null }, trasladoAlmacen: { almacenDestinoId: almacenId } },
      select: {
        skuId: true,
        lote: true,
        fechaProduccion: true,
        fechaVencimiento: true,
        cantidad: true,
        unidadMedida: true,
        proveedorId: true,
        proveedor: { select: { razonSocial: true } },
      },
    }),
    db.trasladoAlmacenItem.findMany({
      where: { skuId: { in: skuIds }, lote: { not: null }, trasladoAlmacen: { almacenOrigenId: almacenId } },
      select: { skuId: true, lote: true, cantidad: true, proveedorId: true },
    }),
  ]);

  const porSkuYLote = new Map<string, Map<string, LoteStock>>();
  function clave(lote: string, proveedorId: string | null): string {
    return `${lote}::${proveedorId ?? ""}`;
  }
  function porSku(skuId: string): Map<string, LoteStock> {
    let m = porSkuYLote.get(skuId);
    if (!m) {
      m = new Map();
      porSkuYLote.set(skuId, m);
    }
    return m;
  }
  function sumar(
    skuId: string,
    lote: string,
    proveedorId: string | null,
    proveedorNombre: string | null,
    cantidad: number,
    fechaProduccion: Date | null,
    fechaVencimiento: Date | null,
    unidadMedida: string
  ) {
    const m = porSku(skuId);
    const k = clave(lote, proveedorId);
    const existente = m.get(k);
    if (existente) {
      existente.cantidad += cantidad;
    } else {
      m.set(k, { lote, proveedorId, proveedorNombre, fechaProduccion, fechaVencimiento, cantidad, unidadMedida });
    }
  }
  function restar(skuId: string, lote: string, proveedorId: string | null, cantidad: number) {
    const existente = porSku(skuId).get(clave(lote, proveedorId));
    if (existente) existente.cantidad -= cantidad;
  }

  for (const ing of ingresos) {
    sumar(
      ing.skuId,
      ing.lote!,
      ing.ingresoAlmacen.proveedorId,
      ing.ingresoAlmacen.proveedor?.razonSocial ?? null,
      Number(ing.cantidad),
      ing.fechaProduccion,
      ing.fechaVencimiento,
      ing.unidadMedida
    );
  }
  for (const t of trasladosEntrantes) {
    sumar(t.skuId, t.lote!, t.proveedorId, t.proveedor?.razonSocial ?? null, Number(t.cantidad), t.fechaProduccion, t.fechaVencimiento, t.unidadMedida);
  }
  for (const c of consumos) {
    restar(c.skuId, c.lote!, c.proveedorId, Number(c.cantidad));
  }
  for (const t of trasladosSalientes) {
    restar(t.skuId, t.lote!, t.proveedorId, Number(t.cantidad));
  }

  const resultado = new Map<string, LoteStock[]>();
  for (const [skuId, porLote] of porSkuYLote) {
    resultado.set(
      skuId,
      [...porLote.values()]
        .map((l) => ({ ...l, cantidad: Math.round(l.cantidad * 1000) / 1000 }))
        .filter((l) => l.cantidad > 0)
        .sort((a, b) => a.lote.localeCompare(b.lote) || (a.proveedorNombre ?? "").localeCompare(b.proveedorNombre ?? ""))
    );
  }
  return resultado;
}

export type FilaReporteStock = {
  almacenId: string;
  almacenCodigo: string;
  almacenNombre: string;
  skuId: string;
  codigo: string;
  descripcion: string;
  unidadMedida: string;
  /** null si este sku+almacén no exige lote. */
  lote: string | null;
  proveedorId: string | null;
  /** "Varios" si este sku sin lote tiene más de un proveedor distinto en su historial de ingresos a este almacén. */
  proveedorNombre: string | null;
  fechaProduccion: Date | null;
  fechaVencimiento: Date | null;
  cantidad: number;
  precioUnitarioPonderado: number | null;
  /** cantidad * precioUnitarioPonderado (USD) — null si todavía no hay costo (sin ingresos valorados). */
  valorizado: number | null;
};

// Reporte de stock (pedido explícito, 2026-11-25): una fila por cada
// sku+almacén+lote(+proveedor) con stock > 0, para el listado total de
// productos del módulo Inventario y del detalle de cada almacén. Reusa
// calcularStockAlmacen (cantidad + ponderado por sku+almacén) y
// calcularStockPorLote (desglose por lote+proveedor, donde aplica) en vez
// de recalcular nada — nunca inventa un costo ni una cantidad nuevos. Si
// un sku+almacén exige lote pero no aparece ningún lote con stock (dato
// histórico sin lote registrado), igual se incluye una fila sin lote con
// la cantidad agregada, para no perder esa cantidad del reporte.
//
// El proveedor de una fila CON lote viene exacto de calcularStockPorLote
// (trazabilidad real, ver su comentario). El de una fila SIN lote es una
// aproximación: el único proveedor que aparece en el historial de
// ingresos de ese sku a este almacén, o "Varios" si hay más de uno, o
// null si no hay ninguno — no se pidió rastrear proveedor fuera del
// flujo de lote, así que no se inventa una trazabilidad exacta ahí.
//
// `almacenId`, si se pasa, acota el cálculo a un solo almacén (lo usa el
// detalle de Almacén, para no recalcular los demás).
export async function calcularReporteStock(almacenId?: string, db: Db = prisma): Promise<FilaReporteStock[]> {
  const almacenes = almacenId
    ? await db.almacen.findMany({ where: { id: almacenId } })
    : await db.almacen.findMany({ where: { activo: true } });

  // Antes, cada sku con lote de cada almacén se procesaba uno por uno con
  // `await` dentro de un for (calcularStockPorLote solo, son 4 queries):
  // con pocos datos no se notaba, pero con el volumen real (varios
  // cientos de sku+almacén con lote, tras la carga de inventario inicial)
  // esto tardaba varios MINUTOS y hacía que /logistica/inventario y
  // /stock-usuarios directamente no cargaran. calcularStockPorLoteBatch
  // (ver arriba) lo resuelve con 4 queries por almacén en total, sin
  // importar cuántos sku tengan lote ahí.
  const resultado: FilaReporteStock[] = [];
  for (const almacen of almacenes) {
    const filasStock = await calcularStockAlmacen(almacen.id, db);
    if (filasStock.length === 0) continue;

    // Proveedor aproximado para skus SIN lote en este almacén: todos los
    // proveedores distintos que aparecen en su historial de ingresos acá.
    const ingresosDelAlmacen = await db.ingresoAlmacenItem.findMany({
      where: { ingresoAlmacen: { almacenId: almacen.id } },
      select: { skuId: true, ingresoAlmacen: { select: { proveedor: { select: { id: true, razonSocial: true } } } } },
    });
    const proveedoresPorSkuSinLote = new Map<string, Map<string, string>>();
    for (const ing of ingresosDelAlmacen) {
      if (!ing.ingresoAlmacen.proveedor) continue;
      const mapa = proveedoresPorSkuSinLote.get(ing.skuId) ?? new Map<string, string>();
      mapa.set(ing.ingresoAlmacen.proveedor.id, ing.ingresoAlmacen.proveedor.razonSocial);
      proveedoresPorSkuSinLote.set(ing.skuId, mapa);
    }
    function proveedorSinLote(skuId: string): { proveedorId: string | null; proveedorNombre: string | null } {
      const distintos = [...(proveedoresPorSkuSinLote.get(skuId)?.entries() ?? [])];
      if (distintos.length === 0) return { proveedorId: null, proveedorNombre: null };
      if (distintos.length === 1) return { proveedorId: distintos[0][0], proveedorNombre: distintos[0][1] };
      return { proveedorId: null, proveedorNombre: "Varios" };
    }

    // Se consulta por TODO sku con stock en este almacén, no solo los que
    // exigen lote (Sku.requiereLote, o almacén de categoría Pesticidas/
    // Fertilizantes) — pedido explícito, 2026-12-18: un ingreso puede
    // anotar lote/fecha de vencimiento en un sku que no lo exige (queda a
    // criterio de quien lo registra), y antes esa fila directamente no se
    // consultaba, perdiendo ese dato en el reporte aunque sí estuviera
    // guardado en IngresoAlmacenItem. calcularStockPorLoteBatch ya filtra
    // `lote: { not: null }` en la propia consulta, así que pasarle todos
    // los sku de una vez no agrega otra ronda de queries (siguen siendo 4
    // por almacén, sin importar cuántos sku traiga la lista).
    const lotesPorSku = await calcularStockPorLoteBatch(
      almacen.id,
      filasStock.map((f) => f.skuId),
      db
    );

    for (const fila of filasStock) {
      const valorizado = (cantidad: number) =>
        fila.precioUnitarioPonderado !== null ? Math.round(cantidad * fila.precioUnitarioPonderado * 100) / 100 : null;
      const lotes = lotesPorSku.get(fila.skuId) ?? [];

      for (const l of lotes) {
        resultado.push({
          almacenId: almacen.id,
          almacenCodigo: almacen.codigo,
          almacenNombre: almacen.nombre,
          skuId: fila.skuId,
          codigo: fila.codigo,
          descripcion: fila.descripcion,
          unidadMedida: l.unidadMedida,
          lote: l.lote,
          proveedorId: l.proveedorId,
          proveedorNombre: l.proveedorNombre,
          fechaProduccion: l.fechaProduccion,
          fechaVencimiento: l.fechaVencimiento,
          cantidad: l.cantidad,
          precioUnitarioPonderado: fila.precioUnitarioPonderado,
          valorizado: valorizado(l.cantidad),
        });
      }

      // Lo que no cae en ningún lote (ej. stock cargado antes de que este
      // sku exigiera lote, o un ingreso/traslado posterior sin lote) sigue
      // siendo stock real: antes, en cuanto el sku tenía AL MENOS un lote
      // en este almacén, solo se mostraban las filas de
      // calcularStockPorLoteBatch y este remanente se perdía en silencio
      // (bug real, 2026-12-11: con 1 lote de 5 y 5 más sin lote, "Stock
      // actual" solo mostraba la fila del lote, como si los otros 5 no
      // existieran). Ahora siempre se muestra aparte si queda algo.
      const cantidadEnLotes = Math.round(lotes.reduce((acc, l) => acc + l.cantidad, 0) * 1000) / 1000;
      const cantidadSinLote = Math.round((fila.cantidad - cantidadEnLotes) * 1000) / 1000;
      if (cantidadSinLote > 0) {
        const { proveedorId, proveedorNombre } = proveedorSinLote(fila.skuId);
        resultado.push({
          almacenId: almacen.id,
          almacenCodigo: almacen.codigo,
          almacenNombre: almacen.nombre,
          skuId: fila.skuId,
          codigo: fila.codigo,
          descripcion: fila.descripcion,
          unidadMedida: fila.unidadMedida,
          lote: null,
          proveedorId,
          proveedorNombre,
          fechaProduccion: null,
          fechaVencimiento: null,
          cantidad: cantidadSinLote,
          precioUnitarioPonderado: fila.precioUnitarioPonderado,
          valorizado: valorizado(cantidadSinLote),
        });
      }
    }
  }

  return resultado.sort(
    (a, b) => a.codigo.localeCompare(b.codigo) || a.almacenNombre.localeCompare(b.almacenNombre) || (a.lote ?? "").localeCompare(b.lote ?? "")
  );
}

export type FilaStockUsuarios = {
  familia: string;
  codigo: string;
  descripcion: string;
  lote: string | null;
  fechaProduccion: Date | null;
  fechaVencimiento: Date | null;
  unidadMedida: string;
  cantidad: number;
};

// Vista pública de solo lectura ("Stock Usuarios", pedido explícito,
// 2026-12-04): sin precio/valorización (no es para eso) y consolidada por
// sku+lote en TODOS los almacenes (a diferencia de calcularReporteStock,
// que reporta por almacén) — reusa esa misma función para el cálculo real
// de cantidades, nunca inventa una cuenta nueva. La Familia (Agroquímico/
// Fertilizante/Ósmosis/Suministros) no es un campo de Sku: se deriva del
// prefijo de 2 letras del código (ver Familia.prefijo), igual criterio
// "NV + prefijo real" que ya usa el resto del sistema para códigos
// marcados como nuevos. Servicios queda fuera: no es stock físico.
//
// Separada en 2 (pedido explícito, 2026-12-04, tras verse que /logistica/
// inventario dejaba de cargar): calcularReporteStock ya es cara (un query
// por sku+almacén con lote), así que la página del dashboard —que YA la
// llama una vez para la pestaña "Stock"— debe reusar ese mismo resultado
// acá en vez de pedirlo de nuevo. agruparStockUsuarios es la parte pura
// (sin queries) que cualquiera puede reusar con filas ya calculadas;
// calcularStockUsuarios (que sí vuelve a consultar todo) queda solo para
// quien no tenga ese resultado a mano, como /stock-usuarios.
export function agruparStockUsuarios(filas: FilaReporteStock[], familias: { prefijo: string; nombre: string }[]): FilaStockUsuarios[] {
  const familiaPorPrefijo = new Map(familias.map((f) => [f.prefijo, f.nombre]));

  function familiaDeCodigo(codigo: string): string | null {
    const sinNv = codigo.startsWith("NV") ? codigo.slice(2) : codigo;
    return familiaPorPrefijo.get(sinNv.slice(0, 2).toUpperCase()) ?? null;
  }

  const porClave = new Map<string, FilaStockUsuarios>();
  for (const f of filas) {
    const familia = familiaDeCodigo(f.codigo);
    if (!familia || familia === "Servicios") continue;
    const clave = `${f.codigo}::${f.lote ?? ""}::${f.fechaProduccion?.getTime() ?? ""}::${f.fechaVencimiento?.getTime() ?? ""}`;
    const existente = porClave.get(clave);
    if (existente) {
      existente.cantidad += f.cantidad;
    } else {
      porClave.set(clave, {
        familia,
        codigo: f.codigo,
        descripcion: f.descripcion,
        lote: f.lote,
        fechaProduccion: f.fechaProduccion,
        fechaVencimiento: f.fechaVencimiento,
        unidadMedida: f.unidadMedida,
        cantidad: f.cantidad,
      });
    }
  }

  return [...porClave.values()]
    .map((f) => ({ ...f, cantidad: Math.round(f.cantidad * 1000) / 1000 }))
    .sort((a, b) => a.codigo.localeCompare(b.codigo) || (a.lote ?? "").localeCompare(b.lote ?? ""));
}

// Para quien no tenga ya un FilaReporteStock[] a mano (hoy, solo
// /stock-usuarios) — vuelve a calcular todo desde cero. La pestaña
// "Stock Usuarios" del dashboard NO debe usar esta función: ya tiene las
// filas de la pestaña "Stock" y debe llamar agruparStockUsuarios con
// ellas directamente, para no pagar calcularReporteStock dos veces en la
// misma carga de página.
export async function calcularStockUsuarios(db: Db = prisma): Promise<FilaStockUsuarios[]> {
  const [filas, familias] = await Promise.all([calcularReporteStock(undefined, db), db.familia.findMany({ where: { activo: true } })]);
  return agruparStockUsuarios(filas, familias);
}

export type TipoMovimientoAlmacen = "INGRESO" | "TRASLADO_ENTRADA" | "TRASLADO_SALIDA" | "CONSUMO" | "DEVOLUCION";

export type FilaMovimientoAlmacen = {
  id: string;
  fecha: Date;
  tipo: TipoMovimientoAlmacen;
  documentoId: string;
  documentoNumero: string;
  skuId: string;
  codigo: string;
  descripcion: string;
  unidadMedida: string;
  lote: string | null;
  fechaProduccion: Date | null;
  fechaVencimiento: Date | null;
  /** Con signo: positiva en Ingreso/Devolución/Traslado entrante, negativa en Consumo/Traslado saliente. */
  cantidad: number;
  /** Placa del vehículo (ConsumoAlmacen.vehiculoPlaca) — solo en Consumo de un almacén de categoría Combustible; null en los demás casos. */
  placa: string | null;
  /** Nombre de quien retiró físicamente el material (ConsumoAlmacen.retiradoPor, texto libre, no necesariamente un usuario del sistema) — solo en Consumo; null en los demás tipos. */
  retiradoPor: string | null;
  /** Campo/Módulo(s) de costeo (ConsumoAlmacenItem.campo, separado con separarCampoModulo) — solo en Consumo; null en los demás tipos. */
  campo: string | null;
  modulo: string | null;
  /** Proveedor, N.º de OC y N.º de guía de remisión del ingreso (IngresoAlmacen.proveedor/ordenCompra/guiaRemision) — solo en Ingreso; null en los demás tipos. */
  proveedorNombre: string | null;
  ordenCompraNumero: string | null;
  guiaRemision: string | null;
  /** Fecha de contabilización del ingreso (IngresoAlmacen.fechaContabilizacion, editable, distinta de `fecha`) — solo en Ingreso; null en los demás tipos. */
  fechaContabilizacion: Date | null;
  /** El precio tal cual quedó grabado en la línea (precio de compra en el Ingreso; costo/ponderado ya guardado en Traslado/Consumo/Devolución). */
  precioUnitario: number;
  /** Ponderado del almacén de origen de este movimiento, EN LA FECHA del movimiento (ver precioUnitarioPonderadoAFecha) — recalculado en vivo, no el guardado. */
  precioPonderado: number | null;
  /** cantidad (con signo) * precioPonderado — null si no se pudo determinar el ponderado. */
  valorizado: number | null;
};

// Historial de movimientos de UN almacén, valorizado (pedido explícito,
// 2026-11-25): junta Ingreso/Traslado/Consumo/Devolución en un solo
// arreglo ordenado por fecha descendente. El "almacén de origen" para el
// ponderado de cada línea es: el propio almacén en Ingreso y Devolución;
// SIEMPRE almacenOrigenId en un Traslado (sin importar si este almacén es
// el origen o el destino); y almacenOrigenId de la línea en un Consumo.
// El ponderado se recalcula en vivo con precioUnitarioPonderadoAFecha
// (memoizado por almacén+sku+día dentro de esta misma llamada) en vez de
// reusar el que quedó grabado en la línea, para que siempre responda
// exactamente al pedido: "el precio ponderado del día en que se ejecuta
// el movimiento, del almacén en el que se dio el movimiento de origen".
export async function calcularMovimientosAlmacen(almacenId: string, db: Db = prisma): Promise<FilaMovimientoAlmacen[]> {
  const [ingresos, trasladosEntrantes, trasladosSalientes, consumos, devoluciones] = await Promise.all([
    db.ingresoAlmacenItem.findMany({
      where: { ingresoAlmacen: { almacenId } },
      include: { sku: true, ingresoAlmacen: { include: { proveedor: true, ordenCompra: true } } },
    }),
    db.trasladoAlmacenItem.findMany({
      where: { trasladoAlmacen: { almacenDestinoId: almacenId } },
      include: { sku: true, trasladoAlmacen: true },
    }),
    db.trasladoAlmacenItem.findMany({
      where: { trasladoAlmacen: { almacenOrigenId: almacenId } },
      include: { sku: true, trasladoAlmacen: true },
    }),
    db.consumoAlmacenItem.findMany({
      where: { almacenOrigenId: almacenId },
      include: { sku: true, consumoAlmacen: true },
    }),
    db.devolucionAlmacenItem.findMany({
      where: { devolucionAlmacen: { almacenId } },
      include: { sku: true, devolucionAlmacen: true },
    }),
  ]);

  // Memoiza el MAPA DE COSTOS completo por almacén+día (no por
  // almacén+sku+día): mapaCostosAlmacen ya calcula el ponderado de TODOS
  // los sku de ese almacén en una sola pasada, así que pedirlo de nuevo
  // para cada sku distinto que se movió el mismo día lo recalculaba desde
  // cero una vez por cada uno (7 queries sobre el historial completo del
  // almacén, cada vez) — en un almacén con muchos sku distintos moviéndose
  // a diario (ej. Suministros) esto hacía que la página tardara varios
  // minutos en cargar. Memoizado por día, se paga una sola vez por fecha
  // distinta, sin importar cuántos sku se muevan ese día.
  const cacheMapaCostosPorDia = new Map<string, Map<string, CostoSku>>();
  async function mapaCostosAFechaCache(origenAlmacenId: string, fecha: Date): Promise<Map<string, CostoSku>> {
    const k = `${origenAlmacenId}::${fecha.toISOString().slice(0, 10)}`;
    if (!cacheMapaCostosPorDia.has(k)) {
      cacheMapaCostosPorDia.set(k, await mapaCostosAlmacen(origenAlmacenId, db, fecha));
    }
    return cacheMapaCostosPorDia.get(k)!;
  }
  async function ponderadoAFechaCache(origenAlmacenId: string, skuId: string, fecha: Date): Promise<number | null> {
    const mapa = await mapaCostosAFechaCache(origenAlmacenId, fecha);
    return mapa.get(skuId)?.precioUnitarioPonderado ?? null;
  }

  const camposCostos = consumos.length > 0 ? await obtenerCamposCostosAgrupados(false) : [];

  const filas: FilaMovimientoAlmacen[] = [];

  for (const ing of ingresos) {
    const cantidad = Number(ing.cantidad);
    // Si el mismo día del ingreso el stock terminó en 0 (p. ej. todo se
    // consumió ese mismo día), el ponderado-al-día da null aunque el
    // ingreso en sí tenga un precio perfectamente definido — en ese caso
    // se usa el propio precio del ingreso en vez de dejarlo sin valorizar.
    const ponderado = (await ponderadoAFechaCache(almacenId, ing.skuId, ing.ingresoAlmacen.fecha)) ?? Number(ing.precioUnitarioUsd);
    filas.push({
      id: ing.id,
      fecha: ing.ingresoAlmacen.fecha,
      tipo: "INGRESO",
      documentoId: ing.ingresoAlmacenId,
      documentoNumero: ing.ingresoAlmacen.numero,
      skuId: ing.skuId,
      codigo: ing.sku.codigo,
      descripcion: ing.sku.descripcion,
      unidadMedida: ing.unidadMedida,
      lote: ing.lote,
      fechaProduccion: ing.fechaProduccion,
      fechaVencimiento: ing.fechaVencimiento,
      cantidad,
      placa: null,
      retiradoPor: null,
      campo: null,
      modulo: null,
      proveedorNombre: ing.ingresoAlmacen.proveedor?.razonSocial ?? null,
      ordenCompraNumero: ing.ingresoAlmacen.ordenCompra?.numero ?? ing.ingresoAlmacen.ocNumero ?? null,
      guiaRemision: ing.ingresoAlmacen.guiaRemision,
      fechaContabilizacion: ing.ingresoAlmacen.fechaContabilizacion,
      precioUnitario: Number(ing.precioUnitarioUsd),
      precioPonderado: ponderado,
      valorizado: Math.round(cantidad * ponderado * 100) / 100,
    });
  }

  for (const t of trasladosEntrantes) {
    const cantidad = Number(t.cantidad);
    const ponderado =
      (await ponderadoAFechaCache(t.trasladoAlmacen.almacenOrigenId, t.skuId, t.trasladoAlmacen.fecha)) ?? Number(t.costoUnitario);
    filas.push({
      id: t.id,
      fecha: t.trasladoAlmacen.fecha,
      tipo: "TRASLADO_ENTRADA",
      documentoId: t.trasladoAlmacenId,
      documentoNumero: t.trasladoAlmacen.numero,
      skuId: t.skuId,
      codigo: t.sku.codigo,
      descripcion: t.sku.descripcion,
      unidadMedida: t.unidadMedida,
      lote: t.lote,
      fechaProduccion: t.fechaProduccion,
      fechaVencimiento: t.fechaVencimiento,
      cantidad,
      placa: null,
      retiradoPor: null,
      campo: null,
      modulo: null,
      proveedorNombre: null,
      ordenCompraNumero: null,
      guiaRemision: null,
      fechaContabilizacion: null,
      precioUnitario: Number(t.costoUnitario),
      precioPonderado: ponderado,
      valorizado: Math.round(cantidad * ponderado * 100) / 100,
    });
  }

  for (const t of trasladosSalientes) {
    const cantidad = -Number(t.cantidad);
    const ponderado =
      (await ponderadoAFechaCache(t.trasladoAlmacen.almacenOrigenId, t.skuId, t.trasladoAlmacen.fecha)) ?? Number(t.costoUnitario);
    filas.push({
      id: t.id,
      fecha: t.trasladoAlmacen.fecha,
      tipo: "TRASLADO_SALIDA",
      documentoId: t.trasladoAlmacenId,
      documentoNumero: t.trasladoAlmacen.numero,
      skuId: t.skuId,
      codigo: t.sku.codigo,
      descripcion: t.sku.descripcion,
      unidadMedida: t.unidadMedida,
      lote: t.lote,
      fechaProduccion: t.fechaProduccion,
      fechaVencimiento: t.fechaVencimiento,
      cantidad,
      placa: null,
      retiradoPor: null,
      campo: null,
      modulo: null,
      proveedorNombre: null,
      ordenCompraNumero: null,
      guiaRemision: null,
      fechaContabilizacion: null,
      precioUnitario: Number(t.costoUnitario),
      precioPonderado: ponderado,
      valorizado: Math.round(cantidad * ponderado * 100) / 100,
    });
  }

  for (const c of consumos) {
    const cantidad = -Number(c.cantidad);
    const ponderado = (await ponderadoAFechaCache(c.almacenOrigenId, c.skuId, c.consumoAlmacen.fecha)) ?? Number(c.precioUnitarioPonderado);
    const { campo, modulos } = separarCampoModulo(c.campo ?? "", camposCostos);
    filas.push({
      id: c.id,
      fecha: c.consumoAlmacen.fecha,
      tipo: "CONSUMO",
      documentoId: c.consumoAlmacenId,
      documentoNumero: c.consumoAlmacen.numero,
      skuId: c.skuId,
      codigo: c.sku.codigo,
      descripcion: c.sku.descripcion,
      unidadMedida: c.unidadMedida,
      lote: c.lote,
      fechaProduccion: c.fechaProduccion,
      fechaVencimiento: c.fechaVencimiento,
      cantidad,
      placa: c.consumoAlmacen.vehiculoPlaca,
      retiradoPor: c.consumoAlmacen.retiradoPor,
      campo: campo || null,
      modulo: modulos.join(", ") || null,
      proveedorNombre: null,
      ordenCompraNumero: null,
      guiaRemision: null,
      fechaContabilizacion: null,
      precioUnitario: Number(c.precioUnitarioPonderado),
      precioPonderado: ponderado,
      valorizado: Math.round(cantidad * ponderado * 100) / 100,
    });
  }

  for (const d of devoluciones) {
    const cantidad = Number(d.cantidad);
    const ponderado = (await ponderadoAFechaCache(almacenId, d.skuId, d.devolucionAlmacen.fecha)) ?? Number(d.precioUnitario);
    filas.push({
      id: d.id,
      fecha: d.devolucionAlmacen.fecha,
      tipo: "DEVOLUCION",
      documentoId: d.devolucionAlmacenId,
      documentoNumero: d.devolucionAlmacen.numero,
      skuId: d.skuId,
      codigo: d.sku.codigo,
      descripcion: d.sku.descripcion,
      unidadMedida: d.unidadMedida,
      lote: d.lote,
      fechaProduccion: d.fechaProduccion,
      fechaVencimiento: d.fechaVencimiento,
      cantidad,
      placa: null,
      retiradoPor: null,
      campo: null,
      modulo: null,
      proveedorNombre: null,
      ordenCompraNumero: null,
      guiaRemision: null,
      fechaContabilizacion: null,
      precioUnitario: Number(d.precioUnitario),
      precioPonderado: ponderado,
      valorizado: Math.round(cantidad * ponderado * 100) / 100,
    });
  }

  return filas.sort((a, b) => b.fecha.getTime() - a.fecha.getTime());
}

export type TipoMovimientoGlobal = "INGRESO" | "TRASLADO" | "CONSUMO" | "DEVOLUCION";

export type FilaMovimientoGlobal = {
  id: string;
  fecha: Date;
  tipo: TipoMovimientoGlobal;
  documentoId: string;
  documentoNumero: string;
  /** Nombre del almacén (Ingreso/Consumo/Devolución) o "Origen → Destino" (Traslado). */
  almacen: string;
  codigo: string;
  descripcion: string;
  unidadMedida: string;
  /** Siempre positiva (a diferencia de FilaMovimientoAlmacen): acá no hay "almacén de referencia" del que restar o sumar. */
  cantidad: number;
  lote: string | null;
  fechaProduccion: Date | null;
  fechaVencimiento: Date | null;
  /** Solo en Consumo: Campo/Módulo(s) de costeo (ConsumoAlmacenItem.campo, separado con separarCampoModulo) — null en los demás tipos. */
  campo: string | null;
  modulo: string | null;
  proveedorId: string | null;
  proveedorNombre: string | null;
  /** En USD (pedido explícito, 2026-12-10): Ingreso/Devolución con su
   * propio subtotal (precio de la OC o, en devolución, el valorizado al
   * momento de devolver); Consumo/Traslado con el valorizado al
   * ponderado del almacén de origen en ese momento (ya guardado en cada
   * línea, no se recalcula "en vivo" — ver el comentario de esta función). */
  valorizado: number;
  /** En USD, mismo origen que `valorizado` por línea (ver su comentario) — Ingreso: precioUnitarioUsd; Traslado: costoUnitario; Consumo: precioUnitarioPonderado; Devolución: precioUnitario. */
  precioUnitario: number;
};

export type FiltrosMovimientosGlobal = {
  /** Coincidencia por N.º de movimiento O razón social del proveedor (pedido explícito, 2026-12-10: antes eran 2 campos separados). */
  busqueda?: string;
  /** Uno o más almacenes — en un Traslado hace match si cualquiera coincide con el origen O el destino. */
  almacenIds?: string[];
  tipo?: TipoMovimientoGlobal;
  desde?: string;
  hasta?: string;
};

// Resumen de movimientos de TODOS los almacenes en un solo listado (pedido
// explícito, 2026-11-27, para el submódulo "Movimientos" dentro de
// Almacenes) — a diferencia de calcularMovimientosAlmacen (que es por
// almacén y valoriza cada línea con el ponderado "en vivo" de ese almacén),
// acá no se valoriza nada: es un listado de trazabilidad/búsqueda, no un
// reporte de costos, así que evita recalcular el ponderado de cada línea
// (sería carísimo sin un almacén de referencia fijo). Un Traslado aparece
// una sola vez (no dos, como en la vista por almacén): una línea con
// "Origen → Destino".
export async function calcularMovimientosGlobal(
  filtros: FiltrosMovimientosGlobal = {},
  db: Db = prisma
): Promise<FilaMovimientoGlobal[]> {
  const rangoFecha =
    filtros.desde || filtros.hasta
      ? {
          ...(filtros.desde && { gte: new Date(`${filtros.desde}T00:00:00`) }),
          ...(filtros.hasta && { lte: new Date(`${filtros.hasta}T23:59:59`) }),
        }
      : undefined;
  const busqueda = filtros.busqueda?.trim() ? { contains: filtros.busqueda.trim(), mode: "insensitive" as const } : undefined;
  const almacenIds = filtros.almacenIds?.length ? filtros.almacenIds : undefined;
  const incluirTipo = (t: TipoMovimientoGlobal) => !filtros.tipo || filtros.tipo === t;

  const [ingresos, traslados, consumos, devoluciones] = await Promise.all([
    incluirTipo("INGRESO")
      ? db.ingresoAlmacenItem.findMany({
          where: {
            ...(busqueda && {
              OR: [
                { ingresoAlmacen: { numero: busqueda } },
                { ingresoAlmacen: { proveedor: { razonSocial: busqueda } } },
                { sku: { OR: [{ codigo: busqueda }, { descripcion: busqueda }] } },
              ],
            }),
            ingresoAlmacen: {
              ...(almacenIds && { almacenId: { in: almacenIds } }),
              ...(rangoFecha && { fecha: rangoFecha }),
            },
          },
          include: { sku: true, ingresoAlmacen: { include: { almacen: true, proveedor: true } } },
        })
      : [],
    incluirTipo("TRASLADO")
      ? db.trasladoAlmacenItem.findMany({
          where: {
            ...(busqueda && {
              OR: [
                { trasladoAlmacen: { numero: busqueda } },
                { proveedor: { razonSocial: busqueda } },
                { sku: { OR: [{ codigo: busqueda }, { descripcion: busqueda }] } },
              ],
            }),
            trasladoAlmacen: {
              ...(almacenIds && { OR: [{ almacenOrigenId: { in: almacenIds } }, { almacenDestinoId: { in: almacenIds } }] }),
              ...(rangoFecha && { fecha: rangoFecha }),
            },
          },
          include: { sku: true, proveedor: true, trasladoAlmacen: { include: { almacenOrigen: true, almacenDestino: true } } },
        })
      : [],
    incluirTipo("CONSUMO")
      ? db.consumoAlmacenItem.findMany({
          where: {
            ...(busqueda && {
              OR: [
                { consumoAlmacen: { numero: busqueda } },
                { proveedor: { razonSocial: busqueda } },
                { sku: { OR: [{ codigo: busqueda }, { descripcion: busqueda }] } },
              ],
            }),
            ...(almacenIds && { almacenOrigenId: { in: almacenIds } }),
            consumoAlmacen: { ...(rangoFecha && { fecha: rangoFecha }) },
          },
          include: { sku: true, proveedor: true, almacenOrigen: true, consumoAlmacen: true },
        })
      : [],
    incluirTipo("DEVOLUCION")
      ? db.devolucionAlmacenItem.findMany({
          where: {
            ...(busqueda && {
              OR: [
                { devolucionAlmacen: { numero: busqueda } },
                { devolucionAlmacen: { proveedor: { razonSocial: busqueda } } },
                { sku: { OR: [{ codigo: busqueda }, { descripcion: busqueda }] } },
              ],
            }),
            devolucionAlmacen: {
              ...(almacenIds && { almacenId: { in: almacenIds } }),
              ...(rangoFecha && { fecha: rangoFecha }),
            },
          },
          include: { sku: true, devolucionAlmacen: { include: { almacen: true, proveedor: true } } },
        })
      : [],
  ]);

  const camposCostos = incluirTipo("CONSUMO") ? await obtenerCamposCostosAgrupados(false) : [];

  const filas: FilaMovimientoGlobal[] = [];

  for (const ing of ingresos) {
    filas.push({
      id: ing.id,
      fecha: ing.ingresoAlmacen.fecha,
      tipo: "INGRESO",
      documentoId: ing.ingresoAlmacenId,
      documentoNumero: ing.ingresoAlmacen.numero,
      almacen: ing.ingresoAlmacen.almacen.nombre,
      codigo: ing.sku.codigo,
      descripcion: ing.sku.descripcion,
      unidadMedida: ing.unidadMedida,
      cantidad: Number(ing.cantidad),
      lote: ing.lote,
      fechaProduccion: ing.fechaProduccion,
      fechaVencimiento: ing.fechaVencimiento,
      campo: null,
      modulo: null,
      proveedorId: ing.ingresoAlmacen.proveedorId,
      proveedorNombre: ing.ingresoAlmacen.proveedor?.razonSocial ?? null,
      valorizado: Number(ing.subtotalUsd),
      precioUnitario: Number(ing.precioUnitarioUsd),
    });
  }

  for (const t of traslados) {
    filas.push({
      id: t.id,
      fecha: t.trasladoAlmacen.fecha,
      tipo: "TRASLADO",
      documentoId: t.trasladoAlmacenId,
      documentoNumero: t.trasladoAlmacen.numero,
      almacen: `${t.trasladoAlmacen.almacenOrigen.nombre} → ${t.trasladoAlmacen.almacenDestino.nombre}`,
      codigo: t.sku.codigo,
      descripcion: t.sku.descripcion,
      unidadMedida: t.unidadMedida,
      cantidad: Number(t.cantidad),
      lote: t.lote,
      fechaProduccion: t.fechaProduccion,
      fechaVencimiento: t.fechaVencimiento,
      campo: null,
      modulo: null,
      proveedorId: t.proveedorId,
      proveedorNombre: t.proveedor?.razonSocial ?? null,
      valorizado: Number(t.valorTotal),
      precioUnitario: Number(t.costoUnitario),
    });
  }

  for (const c of consumos) {
    const { campo, modulos } = separarCampoModulo(c.campo ?? "", camposCostos);
    filas.push({
      id: c.id,
      fecha: c.consumoAlmacen.fecha,
      tipo: "CONSUMO",
      documentoId: c.consumoAlmacenId,
      documentoNumero: c.consumoAlmacen.numero,
      almacen: c.almacenOrigen.nombre,
      codigo: c.sku.codigo,
      descripcion: c.sku.descripcion,
      unidadMedida: c.unidadMedida,
      cantidad: Number(c.cantidad),
      lote: c.lote,
      fechaProduccion: c.fechaProduccion,
      fechaVencimiento: c.fechaVencimiento,
      campo: campo || null,
      modulo: modulos.join(", ") || null,
      proveedorId: c.proveedorId,
      proveedorNombre: c.proveedor?.razonSocial ?? null,
      valorizado: Number(c.valorConsumido),
      precioUnitario: Number(c.precioUnitarioPonderado),
    });
  }

  for (const d of devoluciones) {
    filas.push({
      id: d.id,
      fecha: d.devolucionAlmacen.fecha,
      tipo: "DEVOLUCION",
      documentoId: d.devolucionAlmacenId,
      documentoNumero: d.devolucionAlmacen.numero,
      almacen: d.devolucionAlmacen.almacen.nombre,
      codigo: d.sku.codigo,
      descripcion: d.sku.descripcion,
      unidadMedida: d.unidadMedida,
      cantidad: Number(d.cantidad),
      lote: d.lote,
      fechaProduccion: d.fechaProduccion,
      fechaVencimiento: d.fechaVencimiento,
      campo: null,
      modulo: null,
      proveedorId: d.devolucionAlmacen.proveedorId,
      proveedorNombre: d.devolucionAlmacen.proveedor?.razonSocial ?? null,
      valorizado: Number(d.subtotal),
      precioUnitario: Number(d.precioUnitario),
    });
  }

  return filas.sort((a, b) => b.fecha.getTime() - a.fecha.getTime());
}

// ---------------------------------------------------------------------
// Consumo desde Solicitud de Despacho: la cantidad pendiente de atender de
// un SolicitudDespachoItem es su cantidad menos la suma de
// ConsumoAlmacenItem.cantidad de todos los consumos que ya la referenciaron
// (ver solicitudDespachoItemId en ConsumoAlmacenItem). Igual que la
// Solicitud de Traslado, no hay estado de aprobación: una Solicitud de
// Despacho es atendible apenas se crea.
// ---------------------------------------------------------------------
export async function cantidadPendienteDespachoItem(solicitudDespachoItemId: string, db: Db = prisma): Promise<number> {
  const item = await db.solicitudDespachoItem.findUnique({ where: { id: solicitudDespachoItemId } });
  if (!item) return 0;
  const atendido = await db.consumoAlmacenItem.aggregate({
    where: { solicitudDespachoItemId },
    _sum: { cantidad: true },
  });
  return Number(item.cantidad) - Number(atendido._sum.cantidad ?? 0);
}

export type ItemSolicitudDespachoPendiente = {
  id: string; // SolicitudDespachoItem.id
  skuId: string;
  codigo: string;
  descripcion: string;
  // Para agrupar por categoría de almacén al atender (ver
  // categoriaAlmacenExigidaPorSku) en el flujo "Ver Productos" de
  // consumo-almacen-form.tsx.
  subfamilia: string;
  unidadMedida: string;
  centroCosto: string;
  campo: string | null;
  cantidadSolicitada: number;
  cantidadPendiente: number;
};

export type SolicitudDespachoConPendientes = {
  id: string;
  numero: string;
  fecha: Date;
  area: string;
  items: ItemSolicitudDespachoPendiente[];
};

// Todas las Solicitudes de Despacho con al menos un ítem pendiente de
// atender, para el buscador de "Nuevo Consumo". Una solicitud ya atendida
// por completo (en uno o varios consumos) deja de aparecer. El almacén de
// atención NO viene de la solicitud (el solicitante no elige almacén):
// lo decide quien la atiende, al registrar el Consumo.
export async function calcularSolicitudesDespachoPendientes(db: Db = prisma): Promise<SolicitudDespachoConPendientes[]> {
  const solicitudes = await db.solicitudDespacho.findMany({
    include: { items: { include: { sku: true } } },
    orderBy: { fecha: "asc" },
  });

  const itemIds = solicitudes.flatMap((s) => s.items.map((i) => i.id));
  if (itemIds.length === 0) return [];

  const atendidoPorItem = await db.consumoAlmacenItem.groupBy({
    by: ["solicitudDespachoItemId"],
    where: { solicitudDespachoItemId: { in: itemIds } },
    _sum: { cantidad: true },
  });
  const atendidoMap = new Map(atendidoPorItem.map((a) => [a.solicitudDespachoItemId as string, Number(a._sum.cantidad ?? 0)]));

  const resultado: SolicitudDespachoConPendientes[] = [];
  for (const solicitud of solicitudes) {
    const items: ItemSolicitudDespachoPendiente[] = [];
    for (const item of solicitud.items) {
      const cantidadSolicitada = Number(item.cantidad);
      const atendido = atendidoMap.get(item.id) ?? 0;
      const cantidadPendiente = Math.round((cantidadSolicitada - atendido) * 1000) / 1000;
      if (cantidadPendiente <= 0) continue;
      items.push({
        id: item.id,
        skuId: item.skuId,
        codigo: item.sku.codigo,
        descripcion: item.sku.descripcion,
        subfamilia: item.sku.subfamilia,
        unidadMedida: item.unidadMedida,
        centroCosto: item.centroCosto,
        campo: item.campo,
        cantidadSolicitada,
        cantidadPendiente,
      });
    }
    if (items.length === 0) continue;
    resultado.push({
      id: solicitud.id,
      numero: solicitud.numero,
      fecha: solicitud.fecha,
      area: solicitud.area,
      items,
    });
  }
  return resultado;
}

// Disponible EFECTIVO para pedir en una Solicitud de Despacho NUEVA: el
// stock físico (calcularStockTotal) menos lo que ya está pendiente de
// atender en OTRAS solicitudes todavía abiertas. Nada se descuenta del
// stock real hasta que de verdad se atiende con un Consumo — esto solo
// evita que dos solicitudes distintas puedan pedir, cada una por su
// cuenta, más de lo que en realidad hay.
export async function calcularStockDisponibleDespacho(db: Db = prisma): Promise<FilaStockAlmacen[]> {
  const [stockTotal, pendientes] = await Promise.all([calcularStockTotal(db), calcularSolicitudesDespachoPendientes(db)]);

  const pendientePorSku = new Map<string, number>();
  for (const solicitud of pendientes) {
    for (const item of solicitud.items) {
      pendientePorSku.set(item.skuId, (pendientePorSku.get(item.skuId) ?? 0) + item.cantidadPendiente);
    }
  }

  return stockTotal
    .map((fila) => ({
      ...fila,
      cantidad: Math.round((fila.cantidad - (pendientePorSku.get(fila.skuId) ?? 0)) * 1000) / 1000,
    }))
    .filter((fila) => fila.cantidad > 0);
}

export type StockPorAreaDespacho = {
  skuId: string;
  codigo: string;
  descripcion: string;
  unidadMedida: string;
  categoria: string;
  subfamilia: string;
  /** null = sin ingreso con área registrada (SKU de antes de ese campo, o
   * stock que solo entró por traslado/devolución). */
  areaDetalle: string | null;
  cantidad: number;
};

// Reparto por Área de origen del mismo stock de calcularStockDisponibleDespacho,
// para el selector de "Agregar producto" de Solicitud de Despacho — PROPORCIONAL
// al histórico de ingresos de cada área para ese SKU (ver
// IngresoAlmacenItem.areaDetalle), NO un rastreo exacto: los consumos no se
// descuentan área por área (mismo límite ya documentado en
// IngresoAlmacenItem.area). Sirve para que quien pide sepa de qué área es el
// stock que está por solicitar, no para reservar ese stock de verdad.
export async function calcularStockPorAreaParaDespacho(db: Db = prisma): Promise<StockPorAreaDespacho[]> {
  const disponibleTotal = await calcularStockDisponibleDespacho(db);
  if (disponibleTotal.length === 0) return [];

  const skuIds = disponibleTotal.map((s) => s.skuId);
  const [ingresosPorSkuArea, skusInfo] = await Promise.all([
    db.ingresoAlmacenItem.groupBy({
      by: ["skuId", "areaDetalle"],
      where: { skuId: { in: skuIds } },
      _sum: { cantidad: true },
    }),
    db.sku.findMany({ where: { id: { in: skuIds } }, select: { id: true, categoria: true, subfamilia: true } }),
  ]);
  const infoPorSku = new Map(skusInfo.map((s) => [s.id, s]));

  const totalIngresadoPorSku = new Map<string, number>();
  for (const fila of ingresosPorSkuArea) {
    totalIngresadoPorSku.set(fila.skuId, (totalIngresadoPorSku.get(fila.skuId) ?? 0) + Number(fila._sum.cantidad ?? 0));
  }

  const resultado: StockPorAreaDespacho[] = [];
  for (const disp of disponibleTotal) {
    const info = infoPorSku.get(disp.skuId);
    const categoria = info?.categoria ?? "";
    const subfamilia = info?.subfamilia ?? "";
    const filasDeEsteSku = ingresosPorSkuArea.filter((f) => f.skuId === disp.skuId);
    const totalIngresado = totalIngresadoPorSku.get(disp.skuId) ?? 0;

    if (filasDeEsteSku.length === 0 || totalIngresado <= 0) {
      resultado.push({
        skuId: disp.skuId,
        codigo: disp.codigo,
        descripcion: disp.descripcion,
        unidadMedida: disp.unidadMedida,
        categoria,
        subfamilia,
        areaDetalle: null,
        cantidad: disp.cantidad,
      });
      continue;
    }
    for (const fila of filasDeEsteSku) {
      const proporcion = Number(fila._sum.cantidad ?? 0) / totalIngresado;
      const cantidad = Math.round(disp.cantidad * proporcion * 1000) / 1000;
      if (cantidad <= 0) continue;
      resultado.push({
        skuId: disp.skuId,
        codigo: disp.codigo,
        descripcion: disp.descripcion,
        unidadMedida: disp.unidadMedida,
        categoria,
        subfamilia,
        areaDetalle: fila.areaDetalle,
        cantidad,
      });
    }
  }
  return resultado;
}
