import { z } from "zod";
import { LUGARES_ENTREGA, areasDeGerenciaSolped, type GerenciaSolpedCodigo, type AreaSolpedCodigo } from "@/lib/constants/compras";

// Uno o más sustentos adjuntos al generar una OC/OS (pedido explícito,
// 2026-11-27: antes un solo archivo obligatorio, ahora se puede "Añadir
// sustento" como en Registro de Avance) — cada uno ya subido al bucket
// privado (ver crearUrlSubidaSustentoOrdenAction), nunca el File en sí.
const sustentoOrdenSchema = z.object({
  archivo: z.string().min(1),
  nombreArchivo: z.string().min(1),
});

const AREAS = [
  "PRODUCCION",
  "SUPPLY_CHAIN",
  "FINANZAS",
  "GERENCIA_GENERAL",
  "SERVICIOS_GENERALES",
  "RRHH",
  "CALIDAD_E_INOCUIDAD",
] as const;
// Áreas (nivel 2, dentro de cada Gerencia) — ver AREAS_SOLPED en
// lib/constants/compras.ts, única fuente de la relación Gerencia->Área.
const AREAS_DETALLE = [
  "SANIDAD",
  "RIEGO",
  "PRODUCCION_1",
  "COMPRAS",
  "COMEX",
  "ALMACEN",
  "FINANZAS",
  "GERENCIA_GENERAL",
  "SERVICIOS_GENERALES",
  "RRHH",
  "CALIDAD_E_INOCUIDAD",
] as const;
const CATEGORIAS = ["COMPRA", "SERVICIO"] as const;
const TIPOS_ORDEN = ["ABIERTA", "ESTANDAR"] as const;

const itemSolicitudPedidoSchema = z.object({
  // Solo lo usa editarSolicitudPedidoAction, para saber si la línea ya
  // existía (update) o es nueva (create) — en crearSolicitudPedidoAction
  // simplemente no llega.
  id: z.string().optional(),
  skuId: z.string().min(1, "Selecciona un producto"),
  cantidad: z.coerce.number().positive("La cantidad debe ser mayor a 0"),
  unidadMedida: z.string().min(1),
  // Nombre de un valor de la lista editable Centro de costo (ver
  // lib/listas.ts) — ya no es un enum fijo.
  centroCosto: z.string().min(1, "Selecciona el centro de costo"),
  // Solo para categoría Servicio: detalle puntual del servicio pedido
  // (el SKU solo agrupa, p. ej. "Apicultura").
  descripcion: z.string().max(500).optional().or(z.literal("")),
  // Campo/fundo al que corresponde el pedido: nombre de un valor de la
  // lista editable Campo (ver lib/listas.ts). Obligatorio (pedido
  // explícito, 2026-11-27): toda Solicitud de Pedido que termine en una
  // Orden de Compra/Servicio debe traer el campo definido, igual que
  // centroCosto.
  campo: z.string().trim().min(1, "Selecciona el campo"),
  // Valorización referencial (pedido explícito): puramente informativo,
  // nunca se traslada a la Orden de Compra (ver precioReferencial en
  // SolicitudPedidoItem). Vacío/undefined = "sin precio referencial",
  // nunca se interpreta como 0.
  precioReferencial: z.coerce.number().positive("El precio no puede ser negativo ni cero").optional().nullable(),
});

export const solicitudPedidoSchema = z
  .object({
    categoria: z.enum(CATEGORIAS, { required_error: "Selecciona si es una solicitud de compra o de servicio" }),
    area: z.enum(AREAS, { required_error: "Selecciona la gerencia" }),
    areaDetalle: z.enum(AREAS_DETALLE, { required_error: "Selecciona el área" }),
    fecha: z.coerce.date({ required_error: "La fecha de pedido es obligatoria" }),
    // Hora de registro ("HH:MM"), capturada y bloqueada en el formulario —
    // igual que ConsumoAlmacen.horaRetiro.
    hora: z.string().optional().or(z.literal("")),
    fechaNecesidad: z.coerce.date({ required_error: "La fecha estimada de necesidad es obligatoria" }),
    tipoNecesidad: z.enum(["URGENTE", "ESTANDAR"], { required_error: "Selecciona el tipo de necesidad" }),
    justificacion: z.string().trim().min(15, "Especifica el uso con al menos 15 caracteres").max(500),
    items: z.array(itemSolicitudPedidoSchema).min(1, "Agrega al menos un producto"),
  })
  .superRefine((data, ctx) => {
    if (data.fechaNecesidad < data.fecha) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "La fecha estimada de necesidad no puede ser anterior a la fecha de pedido",
        path: ["fechaNecesidad"],
      });
    }
    const areasValidas = areasDeGerenciaSolped(data.area as GerenciaSolpedCodigo).map((a) => a.valor as string);
    if (!areasValidas.includes(data.areaDetalle)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "El área elegida no corresponde a la gerencia elegida",
        path: ["areaDetalle"],
      });
    }
    if (data.categoria !== "SERVICIO") return;
    data.items.forEach((item, i) => {
      if (!item.descripcion?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Describe el detalle del servicio",
          path: ["items", i, "descripcion"],
        });
      }
    });
  });

export type SolicitudPedidoInput = z.infer<typeof solicitudPedidoSchema>;
export type { AreaSolpedCodigo };

// Programa de Entregas (pedido explícito, 2026-11-25): una línea de la OC
// se puede distribuir en una o más entregas con cantidad y fecha
// tentativa propias — ver programa-entregas-step.tsx. Obligatorio cubrir
// la cantidad COMPLETA de la línea (pedido explícito, 2026-12-10) — pero
// NO aplica a una orden de Servicio (pedido explícito, 2026-12-11): un
// servicio no tiene una "entrega" física que programar, por eso en los 3
// formularios (crear con Solped, Directa, editar) el paso ni se muestra
// para esa categoría y siempre manda `entregas: []` — ver
// validarEntregasCubrenCantidad.
const entregaProgramadaSchema = z.object({
  cantidad: z.coerce.number().positive("La cantidad programada debe ser mayor a 0"),
  fechaTentativa: z.coerce.date({ required_error: "Selecciona la fecha tentativa de la entrega" }),
});

// Revalida, del lado del servidor, que ninguna línea tenga más programado
// de lo que permite su propia cantidad — y, si `exigirCobertura` es true,
// que además la cubra EXACTAMENTE (ni de más ni de menos). `exigirCobertura`
// va en false cuando este schema no conoce todavía la categoría real de la
// orden (OC "con Solped"/edición/plan de entrega, donde la categoría se
// determina o ya vive en la BD) — ahí la cobertura completa se exige
// aparte, en la Server Action, una vez resuelta la categoría real (ver
// programaEntregaCompleto en lib/compras.ts) y se omite del todo si es
// SERVICIO. En `ordenCompraDirectaSchema`, que sí trae la categoría en el
// propio payload, se exige directo acá.
function validarEntregasCubrenCantidad<T extends { cantidad: number; entregas: { cantidad: number }[] }>(
  items: T[],
  ctx: z.RefinementCtx,
  exigirCobertura: boolean,
  path: "items" = "items"
) {
  items.forEach((item, i) => {
    const programado = Math.round(item.entregas.reduce((acc, e) => acc + e.cantidad, 0) * 1000) / 1000;
    const cantidad = Math.round(item.cantidad * 1000) / 1000;
    if (programado > cantidad) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Lo programado (${programado}) no puede superar la cantidad de la línea (${cantidad}).`,
        path: [path, i, "entregas"],
      });
    } else if (exigirCobertura && programado !== cantidad) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `El plan de entrega de esta línea debe cubrir toda la cantidad (programado: ${programado} de ${cantidad}).`,
        path: [path, i, "entregas"],
      });
    }
  });
}

const itemOrdenCompraSchema = z.object({
  solicitudPedidoItemId: z.string().min(1, "Falta el origen de esta línea"),
  skuId: z.string().min(1),
  cantidad: z.coerce.number().positive("La cantidad debe ser mayor a 0"),
  precioUnitario: z.coerce.number().min(0, "El precio unitario no puede ser negativo"),
  gravado: z.coerce.boolean().default(true),
  centroCosto: z.string().min(1, "Selecciona el centro de costo"),
  campo: z.string().optional().or(z.literal("")),
  // Solo para categoría Servicio (OS): detalle y alcance del servicio,
  // precargado de la solicitud y editable aquí.
  descripcion: z.string().max(500).optional().or(z.literal("")),
  entregas: z.array(entregaProgramadaSchema).default([]),
});

export const ordenCompraSchema = z
  .object({
    proveedorId: z.string().min(1, "Selecciona un proveedor"),
    // Fija según el botón con el que se entró (Abierta/Estándar) — no se
    // elige dentro del formulario. ABIERTA exige vigenteHasta; ESTANDAR no
    // la lleva (ver superRefine abajo).
    tipoOrden: z.enum(TIPOS_ORDEN, { required_error: "Falta el tipo de orden" }),
    vigenteHasta: z.coerce.date().optional(),
    fecha: z.coerce.date({ required_error: "La fecha es obligatoria" }),
    // Hora de registro ("HH:MM"), capturada y bloqueada en el formulario —
    // igual que ConsumoAlmacen.horaRetiro.
    hora: z.string().optional().or(z.literal("")),
    fechaEntrega: z.coerce.date({ required_error: "La fecha de entrega es obligatoria" }),
    // Texto libre validado contra el catálogo CONDICION_PAGO en la UI, no un
    // enum fijo (pedido explícito, 2026-11-27 — ver proveedorSchema).
    condicionPago: z.string().trim().min(1, "Selecciona la condición de pago").max(60),
    lugarEntrega: z.enum(LUGARES_ENTREGA, { required_error: "Selecciona el lugar de entrega" }),
    // "Comentario" en la UI — reemplaza lo que antes era la justificación
    // (auto-pulled de la Solped) mostrada de solo lectura; ahora es un
    // comentario propio de la OC/OS, escrito a mano y obligatorio.
    observaciones: z.string().trim().min(15, "El comentario debe tener al menos 15 caracteres").max(500),
    moneda: z.enum(["PEN", "USD"]).default("PEN"),
    items: z.array(itemOrdenCompraSchema).min(1, "Selecciona al menos un ítem pendiente"),
    // Sustento obligatorio (pedido explícito, 2026-11-25): ruta ya subida
    // al bucket privado (ver subirArchivoOrdenCompraAction), nunca el File
    // en sí — el upload va antes, por separado, igual que en Sustentos de
    // Registro de Avance.
    sustentos: z.array(sustentoOrdenSchema).min(1, "Debes adjuntar al menos un sustento de la orden"),
  })
  .superRefine((data, ctx) => {
    if (data.tipoOrden === "ABIERTA" && !data.vigenteHasta) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Selecciona el plazo de vigencia de la orden abierta",
        path: ["vigenteHasta"],
      });
    }
    // Categoría (Compra/Servicio) desconocida acá — la determina la Server
    // Action desde la Solped real; la cobertura completa se exige ahí
    // (ver programaEntregaCompleto), nunca para SERVICIO.
    validarEntregasCubrenCantidad(data.items, ctx, false);
  });

export type OrdenCompraInput = z.infer<typeof ordenCompraSchema>;

// Edición de una OC/OS ya creada (solo en BORRADOR, ver
// editarOrdenCompraAction): una línea con id es una YA EXISTENTE (no se
// puede quitar, solo ajustar cantidad/precio/gravado/descripción — su
// skuId/centroCosto/solicitudPedidoItemId no cambian). Una línea SIN id es
// NUEVA: trae su propio skuId y centroCosto, y — si la orden viene de una
// Solped — también solicitudPedidoItemId (ver superRefine abajo, que
// exige ambos solo cuando no hay id).
const itemOrdenCompraEditSchema = z.object({
  id: z.string().optional(),
  skuId: z.string().optional(),
  centroCosto: z.string().optional(),
  campo: z.string().optional().or(z.literal("")),
  solicitudPedidoItemId: z.string().optional(),
  cantidad: z.coerce.number().positive("La cantidad debe ser mayor a 0"),
  precioUnitario: z.coerce.number().min(0, "El precio unitario no puede ser negativo"),
  gravado: z.coerce.boolean().default(true),
  descripcion: z.string().max(500).optional().or(z.literal("")),
  // Solo para categoría Servicio, en una orden Directa (ver
  // UNIDADES_MEDIDA_SERVICIO) — no se exige acá a nivel de schema (esta
  // orden puede ser "con Solped", donde no aplica); el formulario solo la
  // muestra cuando corresponde.
  unidadMedida: z.string().optional().or(z.literal("")),
  // Programa de Entregas (pedido explícito, 2026-11-25): al editar, el
  // usuario pasa por el mismo paso y reemplaza el programa completo de
  // cada línea (ver editarOrdenCompraAction) — no se "parchea" entrega por
  // entrega.
  entregas: z.array(entregaProgramadaSchema).default([]),
});

export const editarOrdenCompraSchema = z
  .object({
    proveedorId: z.string().min(1, "Selecciona un proveedor"),
    fecha: z.coerce.date({ required_error: "La fecha es obligatoria" }),
    hora: z.string().optional().or(z.literal("")),
    fechaEntrega: z.coerce.date({ required_error: "La fecha de entrega es obligatoria" }),
    // Texto libre validado contra el catálogo CONDICION_PAGO en la UI, no un
    // enum fijo (pedido explícito, 2026-11-27 — ver proveedorSchema).
    condicionPago: z.string().trim().min(1, "Selecciona la condición de pago").max(60),
    lugarEntrega: z.enum(LUGARES_ENTREGA, { required_error: "Selecciona el lugar de entrega" }),
    observaciones: z.string().trim().min(15, "El comentario debe tener al menos 15 caracteres").max(500),
    moneda: z.enum(["PEN", "USD"]).default("PEN"),
    items: z.array(itemOrdenCompraEditSchema).min(1, "La orden debe tener al menos un ítem"),
  })
  .superRefine((data, ctx) => {
    data.items.forEach((item, i) => {
      // Línea nueva en una orden Directa (pedido explícito, 2026-11-27): el
      // campo es tan obligatorio acá como en itemOrdenCompraDirectaSchema —
      // una línea nueva con Solped sigue sin pedirlo (viene fijo de ahí).
      if (!item.id && (!item.skuId || !item.centroCosto || (!item.solicitudPedidoItemId && !item.campo))) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Falta el producto, el centro de costo o el campo de la línea nueva",
          path: ["items", i],
        });
      }
    });
    // Categoría desconocida acá (no va en el payload de edición) — la
    // cobertura completa se exige en editarOrdenCompraAction, que ya tiene
    // orden.categoria de la BD, y nunca para SERVICIO.
    validarEntregasCubrenCantidad(data.items, ctx, false);
  });

export type EditarOrdenCompraInput = z.infer<typeof editarOrdenCompraSchema>;

// Editar Plan de Entrega (pedido explícito, 2026-12-10): a diferencia de
// editarOrdenCompraSchema, esto NO toca ningún otro dato de la orden (ni
// cantidad/precio/centro de costo de la línea) — solo reemplaza el
// programa de entregas de cada línea, y por eso se permite incluso con la
// orden ya APROBADA (ver editarPlanEntregaOrdenCompraAction). `cantidad`
// va solo para validar en el servidor que lo reprogramado siga cubriendo
// exactamente la cantidad de la línea (ver validarEntregasCubrenCantidad) —
// salvo en una orden de Servicio, donde esto no aplica y ni se ofrece el
// botón (ver [id]/page.tsx).
const itemPlanEntregaSchema = z.object({
  ordenCompraItemId: z.string().min(1),
  cantidad: z.coerce.number().positive(),
  entregas: z.array(entregaProgramadaSchema).default([]),
});

export const editarPlanEntregaSchema = z
  .object({
    items: z.array(itemPlanEntregaSchema).min(1, "La orden debe tener al menos un ítem"),
  })
  .superRefine((data, ctx) => {
    // Categoría desconocida acá — se exige en editarPlanEntregaOrdenCompraAction.
    validarEntregasCubrenCantidad(data.items, ctx, false);
  });

export type EditarPlanEntregaInput = z.infer<typeof editarPlanEntregaSchema>;

// Orden "directa": se arma a mano, sin jalar ítems de ninguna Solicitud de
// Pedido (ver crearOrdenCompraDirectaAction) — por eso cada línea trae su
// propio skuId/centroCosto en vez de un solicitudPedidoItemId, y la orden
// necesita su propia categoría (Compra/Servicio) porque no hay solicitud
// de la que heredarla. Sigue pasando por el mismo flujo de firmas según
// monto que una orden normal.
const itemOrdenCompraDirectaSchema = z.object({
  skuId: z.string().min(1, "Selecciona un producto"),
  cantidad: z.coerce.number().positive("La cantidad debe ser mayor a 0"),
  precioUnitario: z.coerce.number().min(0, "El precio unitario no puede ser negativo"),
  gravado: z.coerce.boolean().default(true),
  centroCosto: z.string().min(1, "Selecciona el centro de costo"),
  // Obligatorio en una orden Directa (pedido explícito, 2026-11-25) — a
  // diferencia de una orden "con Solped", donde viene fijo de la
  // solicitud de pedido y no se vuelve a pedir acá.
  campo: z.string().trim().min(1, "Selecciona el campo"),
  descripcion: z.string().max(500).optional().or(z.literal("")),
  // Solo para categoría Servicio: unidad de medida real de esta línea (ver
  // UNIDADES_MEDIDA_SERVICIO) — obligatoria ahí, ver superRefine abajo.
  unidadMedida: z.string().optional().or(z.literal("")),
  entregas: z.array(entregaProgramadaSchema).default([]),
});

export const ordenCompraDirectaSchema = z
  .object({
    categoria: z.enum(CATEGORIAS, { required_error: "Selecciona si es una compra o un servicio" }),
    // Igual que en ordenCompraSchema: fija según el botón con el que se
    // entró (Abierta/Estándar), no se elige dentro del formulario.
    tipoOrden: z.enum(TIPOS_ORDEN, { required_error: "Falta el tipo de orden" }),
    vigenteHasta: z.coerce.date().optional(),
    proveedorId: z.string().min(1, "Selecciona un proveedor"),
    fecha: z.coerce.date({ required_error: "La fecha es obligatoria" }),
    hora: z.string().optional().or(z.literal("")),
    fechaEntrega: z.coerce.date({ required_error: "La fecha de entrega es obligatoria" }),
    // Texto libre validado contra el catálogo CONDICION_PAGO en la UI, no un
    // enum fijo (pedido explícito, 2026-11-27 — ver proveedorSchema).
    condicionPago: z.string().trim().min(1, "Selecciona la condición de pago").max(60),
    lugarEntrega: z.enum(LUGARES_ENTREGA, { required_error: "Selecciona el lugar de entrega" }),
    observaciones: z.string().trim().min(15, "El comentario debe tener al menos 15 caracteres").max(500),
    moneda: z.enum(["PEN", "USD"]).default("PEN"),
    items: z.array(itemOrdenCompraDirectaSchema).min(1, "Agrega al menos un producto"),
    sustentos: z.array(sustentoOrdenSchema).min(1, "Debes adjuntar al menos un sustento de la orden"),
  })
  .superRefine((data, ctx) => {
    if (data.tipoOrden === "ABIERTA" && !data.vigenteHasta) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Selecciona el plazo de vigencia de la orden abierta",
        path: ["vigenteHasta"],
      });
    }
    // Acá sí se conoce la categoría real desde el propio payload: la
    // cobertura completa se exige directo, salvo en Servicio (pedido
    // explícito, 2026-12-11: no aplica el programa de entregas).
    validarEntregasCubrenCantidad(data.items, ctx, data.categoria !== "SERVICIO");
    if (data.categoria !== "SERVICIO") return;
    data.items.forEach((item, i) => {
      if (!item.descripcion?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Describe el detalle del servicio",
          path: ["items", i, "descripcion"],
        });
      }
      if (!item.unidadMedida?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Selecciona la unidad de medida",
          path: ["items", i, "unidadMedida"],
        });
      }
    });
  });

export type OrdenCompraDirectaInput = z.infer<typeof ordenCompraDirectaSchema>;

export const aprobadoresAreaSchema = z.object({
  asignaciones: z.array(
    z.object({
      area: z.enum(AREAS),
      usuarioId: z.string().min(1, "Selecciona un usuario"),
    })
  ),
});

export type AprobadoresAreaInput = z.infer<typeof aprobadoresAreaSchema>;

const ROLES_ESPECIALES = ["GERENTE_SUPPLY", "DISTRICT_CONTROLLER", "GERENTE_GENERAL", "GERENTE_RRHH"] as const;

export const aprobadoresEspecialesSchema = z.object({
  asignaciones: z.array(
    z.object({
      rol: z.enum(ROLES_ESPECIALES),
      usuarioId: z.string().min(1, "Selecciona un usuario"),
    })
  ),
});

export type AprobadoresEspecialesInput = z.infer<typeof aprobadoresEspecialesSchema>;

export const rechazarSolicitudPedidoSchema = z.object({
  comentario: z.string().max(500).optional().or(z.literal("")),
});
