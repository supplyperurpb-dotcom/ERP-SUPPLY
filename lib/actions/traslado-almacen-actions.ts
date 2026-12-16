"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { getUsuarioActual } from "@/lib/auth/session";
import { siguienteNumero, prorratear } from "@/lib/utils";
import { convertirAUsd } from "@/lib/constants/moneda";
import { costosParaValidacion, costosAFecha, stockDisponible, calcularStockPorLote, categoriaEfectivaAlmacen } from "@/lib/stock-almacen";
import { categoriaAlmacenExigidaPorSku, ETIQUETA_CATEGORIA_ALMACEN } from "@/lib/constants/sku";
import { subirArchivo } from "@/lib/storage";
import { trasladoAlmacenSchema, type TrasladoAlmacenInput } from "@/lib/validations/almacen";
import type { Prisma } from "@prisma/client";

export type TrasladoAlmacenActionState = { error?: string; id?: string } | undefined;

type Tx = Prisma.TransactionClient;
type Db = typeof prisma | Tx;

const TIPOS_GUIA_PERMITIDOS = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/heic"];

// Sube la foto/escaneo/PDF de la guía de remisión antes de registrar el
// traslado (el formulario primero sube el archivo y recién con la ruta
// devuelta llama a crear/actualizarTrasladoAlmacenAction) — mismo criterio
// que subirGuiaRemisionIngresoAction.
export async function subirGuiaRemisionTrasladoAction(formData: FormData): Promise<{ path?: string; error?: string }> {
  const archivo = formData.get("archivo");
  if (!(archivo instanceof File) || archivo.size === 0) {
    return { error: "Selecciona un archivo." };
  }
  if (!TIPOS_GUIA_PERMITIDOS.includes(archivo.type)) {
    return { error: "Formato no permitido. Sube una foto (JPG/PNG/HEIC) o un PDF." };
  }
  if (archivo.size > 10 * 1024 * 1024) {
    return { error: "El archivo no puede superar 10 MB." };
  }

  const usuario = await getUsuarioActual();
  if (!usuario) return { error: "Debes iniciar sesión." };

  const extension = archivo.name.includes(".") ? archivo.name.split(".").pop() : "bin";
  const ruta = `traslados-almacen/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${extension}`;

  try {
    const path = await subirArchivo(ruta, archivo);
    return { path };
  } catch (e) {
    console.error("Error subiendo guía de remisión:", e);
    return { error: e instanceof Error ? e.message : "No se pudo subir el archivo." };
  }
}

// Igual que en Ingreso y Consumo: si el almacén de ORIGEN es de categoría
// Agroquímicos y Fertilizantes, TODA línea exige lote; en cualquier otro
// almacén, solo las líneas de un SKU con Sku.requiereLote (pedido explícito
// 2026-12-08, mismo criterio ya corregido en Consumo). El lote puntual
// elegido debe tener stock suficiente (no solo el total del SKU).
//
// Excepción (pedido explícito, 2026-12-16, mismo criterio que Consumo): un
// SKU puede tener, además de sus lotes reales, una porción de stock SIN
// lote (stock inicial cargado antes de que existiera el seguimiento por
// lote) — ahí lote="" (el sentinel SIN_LOTE del formulario) se acepta sin
// exigir fecha de producción/vencimiento, que nunca se conocieron.
async function validarLotesSiAplica(
  almacenOrigen: { id: string; nombre: string; categoriaGeneral: string | null },
  items: TrasladoAlmacenInput["items"],
  db: Db
): Promise<{ error?: string }> {
  const categoriaExigeLote = almacenOrigen.categoriaGeneral === "PESTICIDAS" || almacenOrigen.categoriaGeneral === "FERTILIZANTES";

  const skus = await db.sku.findMany({
    where: { id: { in: [...new Set(items.map((i) => i.skuId))] } },
    select: { id: true, codigo: true, requiereLote: true },
  });
  const skuPorId = new Map(skus.map((s) => [s.id, s]));

  const itemsConLote = items.filter((item) => categoriaExigeLote || (skuPorId.get(item.skuId)?.requiereLote ?? false));
  if (itemsConLote.length === 0) return {};

  const itemsSinLote = itemsConLote.filter((item) => !item.lote?.trim());
  const itemsConLoteReal = itemsConLote.filter((item) => item.lote?.trim());

  for (const item of itemsConLoteReal) {
    if (!item.fechaProduccion || !item.fechaVencimiento) {
      return {
        error: `${skuPorId.get(item.skuId)?.codigo ?? item.skuId}: lote, fecha de producción y fecha de vencimiento son obligatorios para este producto.`,
      };
    }
  }

  const cantidadPorSkuLote = new Map<string, number>();
  for (const item of itemsConLoteReal) {
    const clave = `${item.skuId}::${item.lote}::${item.proveedorId ?? ""}`;
    cantidadPorSkuLote.set(clave, (cantidadPorSkuLote.get(clave) ?? 0) + item.cantidad);
  }
  for (const item of itemsConLoteReal) {
    const clave = `${item.skuId}::${item.lote}::${item.proveedorId ?? ""}`;
    const cantidadSolicitada = cantidadPorSkuLote.get(clave)!;
    const lotes = await calcularStockPorLote(almacenOrigen.id, item.skuId, db);
    const disponible = lotes.find((l) => l.lote === item.lote && (l.proveedorId ?? "") === (item.proveedorId ?? ""))?.cantidad ?? 0;
    if (cantidadSolicitada > disponible) {
      return {
        error: `No hay suficiente stock del lote ${item.lote} de ${skuPorId.get(item.skuId)?.codigo ?? item.skuId} en ${almacenOrigen.nombre} (disponible: ${disponible}, solicitado: ${cantidadSolicitada}).`,
      };
    }
  }

  const cantidadSinLotePorSku = new Map<string, number>();
  for (const item of itemsSinLote) {
    cantidadSinLotePorSku.set(item.skuId, (cantidadSinLotePorSku.get(item.skuId) ?? 0) + item.cantidad);
  }
  for (const [skuId, cantidadSolicitada] of cantidadSinLotePorSku) {
    const [total, lotes] = await Promise.all([
      stockDisponible(almacenOrigen.id, skuId, db),
      calcularStockPorLote(almacenOrigen.id, skuId, db),
    ]);
    const enLotes = lotes.reduce((acc, l) => acc + l.cantidad, 0);
    const disponibleSinLote = Math.round((total - enLotes) * 1000) / 1000;
    if (cantidadSolicitada > disponibleSinLote) {
      return {
        error: `No hay suficiente stock sin lote de ${skuPorId.get(skuId)?.codigo ?? skuId} en ${almacenOrigen.nombre} (disponible: ${disponibleSinLote}, solicitado: ${cantidadSolicitada}).`,
      };
    }
  }

  return {};
}

// El almacén de destino siempre debe ser de la MISMA categoría general que
// el de origen (Pesticidas solo traslada a Pesticidas, Fertilizantes a
// Fertilizantes, Combustible a Combustible, etc.) y cada producto solo
// puede salir de la categoría de almacén que le corresponde según su tipo
// — ver categoriaAlmacenExigidaPorSku. Como el destino ya queda forzado a
// ser igual al origen, validar el origen alcanza para ambos.
async function validarCategoriasSiAplica(
  almacenOrigen: { nombre: string; esGeneral: boolean; categoriaGeneral: string | null; almacenPadreId: string | null },
  almacenDestino: { nombre: string; esGeneral: boolean; categoriaGeneral: string | null; almacenPadreId: string | null },
  items: TrasladoAlmacenInput["items"],
  db: Db
): Promise<{ error?: string }> {
  const [categoriaOrigen, categoriaDestino] = await Promise.all([
    categoriaEfectivaAlmacen(almacenOrigen, db),
    categoriaEfectivaAlmacen(almacenDestino, db),
  ]);
  if (categoriaOrigen !== categoriaDestino) {
    return {
      error: `El almacén de destino (${almacenDestino.nombre}) debe ser de la misma categoría que el de origen (${almacenOrigen.nombre}).`,
    };
  }

  const skuIds = [...new Set(items.map((i) => i.skuId))];
  const skus = await db.sku.findMany({ where: { id: { in: skuIds } }, select: { codigo: true, descripcion: true, subfamilia: true } });
  for (const sku of skus) {
    const categoriaExigida = categoriaAlmacenExigidaPorSku(sku);
    if (categoriaExigida && categoriaOrigen !== categoriaExigida) {
      return {
        error: `${sku.codigo} solo se puede trasladar entre almacenes de categoría ${ETIQUETA_CATEGORIA_ALMACEN[categoriaExigida]} (${almacenOrigen.nombre} no lo es).`,
      };
    }
  }

  return {};
}

export async function crearTrasladoAlmacenAction(data: TrasladoAlmacenInput): Promise<TrasladoAlmacenActionState> {
  const parsed = trasladoAlmacenSchema.safeParse(data);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }
  const { fecha, hora, almacenOrigenId, almacenDestinoId, guiaRemision, guiaRemisionArchivo, observaciones, items } = parsed.data;
  // El flete y los datos de transporte se quitaron de este flujo (ver
  // trasladoAlmacenSchema): quedan siempre en 0/null, pero las columnas
  // *Asignado siguen existiendo porque las usa el costeo ponderado
  // (mapaCostosAlmacen).
  const moneda = "PEN" as const;

  const [almacenOrigen, almacenDestino] = await Promise.all([
    prisma.almacen.findUnique({ where: { id: almacenOrigenId } }),
    prisma.almacen.findUnique({ where: { id: almacenDestinoId } }),
  ]);
  if (!almacenOrigen || !almacenDestino) {
    return { error: "Uno de los almacenes seleccionados ya no existe. Actualiza la página e intenta de nuevo." };
  }
  if (!almacenOrigen.activo || !almacenDestino.activo) {
    return { error: "Uno de los almacenes seleccionados está inactivo. Actívalo antes de trasladar." };
  }

  const permisoCategorias = await validarCategoriasSiAplica(almacenOrigen, almacenDestino, items, prisma);
  if (permisoCategorias.error) return permisoCategorias;

  const permisoLotes = await validarLotesSiAplica(almacenOrigen, items, prisma);
  if (permisoLotes.error) return permisoLotes;

  // Validar stock disponible en el almacén de origen para cada línea antes
  // de mover nada (si dos líneas repiten el mismo SKU, se valida la suma), y
  // de paso obtener el costo unitario ponderado del origen: el producto
  // "viaja" con ese costo hacia el almacén de destino.
  const cantidadPorSku = new Map<string, number>();
  for (const item of items) {
    cantidadPorSku.set(item.skuId, (cantidadPorSku.get(item.skuId) ?? 0) + item.cantidad);
  }
  // El stock disponible se valida contra el total físico de AHORA
  // (costosParaValidacion), pero el costo con el que "viaja" el producto
  // hacia el destino es el ponderado tal como era en `fecha` (el día del
  // traslado) — no el de hoy, ver costosAFecha.
  const [costosOrigen, costosHistoricos] = await Promise.all([costosParaValidacion(almacenOrigenId), costosAFecha(almacenOrigenId, fecha)]);
  const costoUnitarioPorSku = new Map<string, number>();
  for (const [skuId, cantidadSolicitada] of cantidadPorSku) {
    const costo = costosOrigen.get(skuId);
    const disponible = costo?.cantidad ?? 0;
    if (cantidadSolicitada > disponible) {
      const sku = await prisma.sku.findUnique({ where: { id: skuId }, select: { codigo: true } });
      return {
        error: `No hay suficiente stock de ${sku?.codigo ?? skuId} en ${almacenOrigen.nombre} (disponible: ${disponible}, solicitado: ${cantidadSolicitada}).`,
      };
    }
    const costoHistorico = costosHistoricos.get(skuId);
    if (costoHistorico?.precioUnitarioPonderado === null || costoHistorico?.precioUnitarioPonderado === undefined) {
      const sku = await prisma.sku.findUnique({ where: { id: skuId }, select: { codigo: true } });
      return {
        error: `No se pudo determinar el costo unitario ponderado de ${sku?.codigo ?? skuId} en ${almacenOrigen.nombre} hasta la fecha de este traslado.`,
      };
    }
    costoUnitarioPorSku.set(skuId, costoHistorico.precioUnitarioPonderado);
  }

  // El flete se prorratea entre los items según su participación en el
  // valor total (cantidad x costo unitario del origen, en USD) del
  // traslado. El flete mismo puede registrarse en Soles o Dólares (moneda
  // del traslado); su equivalente en Dólares es lo que usa el costeo del
  // almacén de destino (ver mapaCostosAlmacen).
  const valoresTotales = items.map((item) => item.cantidad * costoUnitarioPorSku.get(item.skuId)!);
  const fletePorItem = prorratear(0, valoresTotales);
  const fletePorItemUsd = fletePorItem.map((f) => convertirAUsd(f, moneda));

  try {
    const usuario = await getUsuarioActual();

    const nuevoTraslado = await prisma.$transaction(async (tx) => {
      const existentes = await tx.trasladoAlmacen.findMany({ select: { numero: true } });
      const numero = siguienteNumero(existentes.map((t) => t.numero), "TA-");

      const traslado = await tx.trasladoAlmacen.create({
        data: {
          numero,
          fecha,
          hora: hora || null,
          almacenOrigenId,
          almacenDestinoId,
          moneda,
          guiaRemision,
          guiaRemisionArchivo,
          remitenteRuc: null,
          remitente: null,
          flete: null,
          observaciones: observaciones || null,
          creadoPorId: usuario?.id,
        },
      });

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const costoUnitario = costoUnitarioPorSku.get(item.skuId)!;
        await tx.trasladoAlmacenItem.create({
          data: {
            trasladoAlmacenId: traslado.id,
            skuId: item.skuId,
            cantidad: item.cantidad,
            unidadMedida: item.unidadMedida,
            costoUnitario,
            valorTotal: valoresTotales[i],
            fleteAsignado: fletePorItem[i],
            fleteAsignadoUsd: fletePorItemUsd[i],
            lote: item.lote || null,
            proveedorId: item.proveedorId || null,
            fechaProduccion: item.fechaProduccion ?? null,
            fechaVencimiento: item.fechaVencimiento ?? null,
          },
        });

        await tx.movimientoStock.create({
          data: {
            skuId: item.skuId,
            almacenOrigenId,
            almacenDestinoId,
            tipo: "TRANSFERENCIA",
            cantidad: item.cantidad,
            unidadMedida: item.unidadMedida,
            documentoOrigenTipo: "TRASLADO_ALMACEN",
            documentoOrigenId: traslado.id,
            fecha,
            observaciones: observaciones || null,
            creadoPorId: usuario?.id,
          },
        });
      }

      return traslado;
    });

    revalidatePath("/logistica/almacenes");
    revalidatePath(`/logistica/almacenes/${almacenOrigenId}`);
    revalidatePath(`/logistica/almacenes/${almacenDestinoId}`);
    revalidatePath("/logistica/almacenes/traslados");
    return { id: nuevoTraslado.id };
  } catch (e) {
    console.error("Error inesperado en crearTrasladoAlmacenAction:", e);
    return { error: e instanceof Error ? `Error inesperado: ${e.message}` : "Error inesperado al guardar el traslado." };
  }
}

export async function actualizarTrasladoAlmacenAction(
  id: string,
  data: TrasladoAlmacenInput
): Promise<TrasladoAlmacenActionState> {
  const parsed = trasladoAlmacenSchema.safeParse(data);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }
  const { fecha, hora, almacenOrigenId, almacenDestinoId, guiaRemision, guiaRemisionArchivo, observaciones, items } = parsed.data;
  const moneda = "PEN" as const;

  const existente = await prisma.trasladoAlmacen.findUnique({
    where: { id },
    include: { items: true },
  });
  if (!existente) return { error: "El traslado ya no existe." };

  // Antes de tocar nada: ¿el destino todavía tiene, de cada producto, al
  // menos lo que este traslado le trajo? Si no, parte de ese stock ya se
  // movió o se consumió desde entonces y no se puede reversar sin dejar el
  // destino en negativo.
  for (const item of existente.items) {
    const disponibleDestino = await stockDisponible(existente.almacenDestinoId, item.skuId);
    if (disponibleDestino < Number(item.cantidad)) {
      const sku = await prisma.sku.findUnique({ where: { id: item.skuId }, select: { codigo: true } });
      return {
        error: `No se puede editar: parte de lo que trajo este traslado (${sku?.codigo ?? item.skuId}) ya se movió o se consumió del almacén de destino.`,
      };
    }
  }

  const [almacenOrigen, almacenDestino] = await Promise.all([
    prisma.almacen.findUnique({ where: { id: almacenOrigenId } }),
    prisma.almacen.findUnique({ where: { id: almacenDestinoId } }),
  ]);
  if (!almacenOrigen || !almacenDestino) {
    return { error: "Uno de los almacenes seleccionados ya no existe. Actualiza la página e intenta de nuevo." };
  }

  const cantidadPorSku = new Map<string, number>();
  for (const item of items) {
    cantidadPorSku.set(item.skuId, (cantidadPorSku.get(item.skuId) ?? 0) + item.cantidad);
  }

  try {
    const usuario = await getUsuarioActual();

    await prisma.$transaction(async (tx) => {
      // Se borran primero los efectos viejos para que la validación de
      // abajo (con el mismo `tx`) vea el mundo sin este traslado.
      await tx.movimientoStock.deleteMany({ where: { documentoOrigenId: id, documentoOrigenTipo: "TRASLADO_ALMACEN" } });
      await tx.trasladoAlmacenItem.deleteMany({ where: { trasladoAlmacenId: id } });

      const permisoCategorias = await validarCategoriasSiAplica(almacenOrigen, almacenDestino, items, tx);
      if (permisoCategorias.error) throw new Error(permisoCategorias.error);

      const permisoLotes = await validarLotesSiAplica(almacenOrigen, items, tx);
      if (permisoLotes.error) throw new Error(permisoLotes.error);

      const [costosOrigen, costosHistoricos] = await Promise.all([
        costosParaValidacion(almacenOrigenId, tx),
        costosAFecha(almacenOrigenId, fecha, tx),
      ]);
      const costoUnitarioPorSku = new Map<string, number>();
      for (const [skuId, cantidadSolicitada] of cantidadPorSku) {
        const costo = costosOrigen.get(skuId);
        const disponible = costo?.cantidad ?? 0;
        if (cantidadSolicitada > disponible) {
          const sku = await tx.sku.findUnique({ where: { id: skuId }, select: { codigo: true } });
          throw new Error(
            `No hay suficiente stock de ${sku?.codigo ?? skuId} en ${almacenOrigen.nombre} (disponible: ${disponible}, solicitado: ${cantidadSolicitada}).`
          );
        }
        const costoHistorico = costosHistoricos.get(skuId);
        if (costoHistorico?.precioUnitarioPonderado === null || costoHistorico?.precioUnitarioPonderado === undefined) {
          const sku = await tx.sku.findUnique({ where: { id: skuId }, select: { codigo: true } });
          throw new Error(
            `No se pudo determinar el costo unitario ponderado de ${sku?.codigo ?? skuId} en ${almacenOrigen.nombre} hasta la fecha de este traslado.`
          );
        }
        costoUnitarioPorSku.set(skuId, costoHistorico.precioUnitarioPonderado);
      }

      const valoresTotales = items.map((item) => item.cantidad * costoUnitarioPorSku.get(item.skuId)!);
      const fletePorItem = prorratear(0, valoresTotales);
      const fletePorItemUsd = fletePorItem.map((f) => convertirAUsd(f, moneda));

      await tx.trasladoAlmacen.update({
        where: { id },
        data: {
          fecha,
          hora: hora || null,
          almacenOrigenId,
          almacenDestinoId,
          moneda,
          guiaRemision,
          guiaRemisionArchivo,
          remitenteRuc: null,
          remitente: null,
          flete: null,
          observaciones: observaciones || null,
        },
      });

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const costoUnitario = costoUnitarioPorSku.get(item.skuId)!;
        await tx.trasladoAlmacenItem.create({
          data: {
            trasladoAlmacenId: id,
            skuId: item.skuId,
            cantidad: item.cantidad,
            unidadMedida: item.unidadMedida,
            costoUnitario,
            valorTotal: valoresTotales[i],
            fleteAsignado: fletePorItem[i],
            fleteAsignadoUsd: fletePorItemUsd[i],
            lote: item.lote || null,
            proveedorId: item.proveedorId || null,
            fechaProduccion: item.fechaProduccion ?? null,
            fechaVencimiento: item.fechaVencimiento ?? null,
          },
        });

        await tx.movimientoStock.create({
          data: {
            skuId: item.skuId,
            almacenOrigenId,
            almacenDestinoId,
            tipo: "TRANSFERENCIA",
            cantidad: item.cantidad,
            unidadMedida: item.unidadMedida,
            documentoOrigenTipo: "TRASLADO_ALMACEN",
            documentoOrigenId: id,
            fecha,
            observaciones: observaciones || null,
            creadoPorId: usuario?.id,
          },
        });
      }
    });

    revalidatePath("/logistica/almacenes");
    revalidatePath(`/logistica/almacenes/${existente.almacenOrigenId}`);
    revalidatePath(`/logistica/almacenes/${existente.almacenDestinoId}`);
    revalidatePath(`/logistica/almacenes/${almacenOrigenId}`);
    revalidatePath(`/logistica/almacenes/${almacenDestinoId}`);
    revalidatePath("/logistica/almacenes/traslados");
    revalidatePath(`/logistica/almacenes/traslados/${id}`);
    return { id };
  } catch (e) {
    console.error("Error inesperado en actualizarTrasladoAlmacenAction:", e);
    return { error: e instanceof Error ? e.message : "Error inesperado al actualizar el traslado." };
  }
}

export async function eliminarTrasladoAlmacenAction(id: string): Promise<{ error?: string } | undefined> {
  try {
    const traslado = await prisma.trasladoAlmacen.findUnique({ where: { id }, include: { items: true } });
    if (!traslado) return { error: "El traslado ya no existe." };

    for (const item of traslado.items) {
      const disponibleDestino = await stockDisponible(traslado.almacenDestinoId, item.skuId);
      if (disponibleDestino < Number(item.cantidad)) {
        const sku = await prisma.sku.findUnique({ where: { id: item.skuId }, select: { codigo: true } });
        return {
          error: `No se puede eliminar: parte de lo que trajo este traslado (${sku?.codigo ?? item.skuId}) ya se movió o se consumió del almacén de destino.`,
        };
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.movimientoStock.deleteMany({ where: { documentoOrigenId: id, documentoOrigenTipo: "TRASLADO_ALMACEN" } });
      await tx.trasladoAlmacenItem.deleteMany({ where: { trasladoAlmacenId: id } });
      await tx.trasladoAlmacen.delete({ where: { id } });
    });

    revalidatePath("/logistica/almacenes");
    revalidatePath(`/logistica/almacenes/${traslado.almacenOrigenId}`);
    revalidatePath(`/logistica/almacenes/${traslado.almacenDestinoId}`);
    revalidatePath("/logistica/almacenes/traslados");
    return undefined;
  } catch (e) {
    console.error("Error inesperado en eliminarTrasladoAlmacenAction:", e);
    return { error: e instanceof Error ? e.message : "Error inesperado al eliminar el traslado." };
  }
}
