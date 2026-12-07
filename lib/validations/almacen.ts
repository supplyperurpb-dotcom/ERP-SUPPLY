import { z } from "zod";

const CATEGORIAS_GENERAL = ["PESTICIDAS", "FERTILIZANTES", "COMBUSTIBLE", "SUMINISTROS", "EMPAQUES"] as const;

// Un almacén general es donde se registran los ingresos (ver
// ingresoAlmacenSchema); un sub-almacén solo recibe por traslado desde su
// general (o de otro sub), nunca por ingreso directo.
export const almacenSchema = z
  .object({
    // Se genera solo (ALM- + correlativo de 4 dígitos, ver
    // crearAlmacenAction) — nunca lo manda el cliente al crear. Al editar
    // viaja de todos modos en el formulario (input readOnly) pero el
    // servidor lo ignora: el código no se puede cambiar.
    nombre: z.string().min(1, "El nombre es obligatorio").max(150),
    tipo: z.enum(["INSUMOS", "AGROQUIMICOS", "MATERIAL_EMPAQUE", "CAMARA_FRIO", "OTRO"], {
      required_error: "Selecciona el tipo",
    }),
    ubicacion: z.string().max(200).optional().or(z.literal("")),
    activo: z.coerce.boolean().default(true),
    esGeneral: z.coerce.boolean().default(true),
    // Obligatoria si esGeneral=true: determina si en el ingreso el
    // lote/fechas son obligatorios, opcionales o no aplican.
    categoriaGeneral: z.enum(CATEGORIAS_GENERAL).optional().or(z.literal("")),
    // Obligatorio si esGeneral=false: a qué almacén general pertenece.
    almacenPadreId: z.string().optional().or(z.literal("")),
  })
  .superRefine((data, ctx) => {
    if (data.esGeneral && !data.categoriaGeneral) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Selecciona la categoría del almacén general",
        path: ["categoriaGeneral"],
      });
    }
    if (!data.esGeneral && !data.almacenPadreId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Selecciona el almacén general al que pertenece",
        path: ["almacenPadreId"],
      });
    }
  });

export type AlmacenInput = z.infer<typeof almacenSchema>;

// El ingreso ahora se arma a partir de una Orden de Compra real: cada línea
// apunta a su OrdenCompraItem (de ahí sale el sku/precio, ver
// crearIngresoAlmacenAction) y solo se captura cuánto se recibe ahora —
// nunca más que lo pendiente de esa línea — y, según la categoría del
// almacén general, el lote/fechas (obligatorios en Agroquímicos y
// Fertilizantes, opcionales en Suministros, no aplican en los demás).
const itemIngresoSchema = z.object({
  ordenCompraItemId: z.string().min(1, "Falta el origen de esta línea"),
  skuId: z.string().min(1),
  cantidad: z.coerce.number().positive("La cantidad debe ser mayor a 0"),
  unidadMedida: z.string().min(1),
  lote: z.string().max(60).optional().or(z.literal("")),
  fechaProduccion: z.coerce.date().optional(),
  fechaVencimiento: z.coerce.date().optional(),
});

export const ingresoAlmacenSchema = z
  .object({
    // Fecha del ingreso: siempre hoy, bloqueada en el formulario — no viaja
    // como input del usuario, ver crearIngresoAlmacenAction.
    fecha: z.coerce.date({ required_error: "La fecha de recepción es obligatoria" }),
    // A diferencia de fecha, esta sí la elige el usuario — pero nunca puede
    // ser posterior a hoy (no se pueden contabilizar ingresos "a futuro").
    fechaContabilizacion: z.coerce.date({ required_error: "La fecha de contabilización es obligatoria" }),
    // Hora de registro ("HH:MM"), capturada y bloqueada en el formulario —
    // igual que ConsumoAlmacen.horaRetiro.
    hora: z.string().optional().or(z.literal("")),
    ordenCompraId: z.string().min(1, "Selecciona una orden de compra"),
    almacenId: z.string().min(1, "Selecciona el almacén"),
    guiaRemision: z.string().trim().min(1, "El número de guía de remisión es obligatorio").max(60),
    // Ruta en Supabase Storage del archivo ya subido (foto/escaneo/PDF) de
    // la guía de remisión física — ver lib/storage.ts. Obligatorio: sin
    // sustento no se puede registrar el ingreso.
    guiaRemisionArchivo: z.string().min(1, "Adjunta la guía de remisión (foto o PDF)"),
    observaciones: z.string().max(500).optional().or(z.literal("")),
    items: z.array(itemIngresoSchema).min(1, "Agrega al menos un producto"),
  })
  .superRefine((data, ctx) => {
    const hoy = new Date();
    hoy.setHours(23, 59, 59, 999);
    if (data.fechaContabilizacion > hoy) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "La fecha de contabilización no puede ser posterior a hoy",
        path: ["fechaContabilizacion"],
      });
    }
  });

export type IngresoAlmacenInput = z.infer<typeof ingresoAlmacenSchema>;

const itemTrasladoSchema = z.object({
  skuId: z.string().min(1, "Selecciona un producto"),
  cantidad: z.coerce.number().positive("La cantidad debe ser mayor a 0"),
  unidadMedida: z.string().min(1),
  // Obligatorios solo si el almacén de origen es de categoría
  // PESTICIDAS o FERTILIZANTES (lo exige el servidor, ver
  // crearTrasladoAlmacenAction) — de qué lote sale, y ese mismo lote viaja
  // con el ítem hasta el almacén de destino. Igual que en ingreso/consumo.
  lote: z.string().max(60).optional().or(z.literal("")),
  // Proveedor del lote elegido (pedido explícito, 2026-11-25): "viaja" con
  // el producto igual que el costo unitario — ver calcularStockPorLote en
  // lib/stock-almacen.ts, que ahora agrupa por lote+proveedor.
  proveedorId: z.string().optional().or(z.literal("")),
  fechaProduccion: z.coerce.date().optional(),
  fechaVencimiento: z.coerce.date().optional(),
});

export const trasladoAlmacenSchema = z
  .object({
    fecha: z.coerce.date({ required_error: "La fecha es obligatoria" }),
    // Hora de registro ("HH:MM"), capturada y bloqueada en el formulario —
    // igual que ConsumoAlmacen.horaRetiro.
    hora: z.string().optional().or(z.literal("")),
    almacenOrigenId: z.string().min(1, "Selecciona el almacén de origen"),
    almacenDestinoId: z.string().min(1, "Selecciona el almacén de destino"),
    guiaRemision: z.string().trim().min(1, "El número de guía de remisión es obligatorio").max(60),
    // Ruta en Supabase Storage del archivo ya subido (foto/escaneo/PDF) de
    // la guía de remisión física — ver lib/storage.ts. Obligatorio, igual
    // que en el ingreso.
    guiaRemisionArchivo: z.string().min(1, "Adjunta la guía de remisión (foto o PDF)"),
    observaciones: z.string().max(500).optional().or(z.literal("")),
    items: z.array(itemTrasladoSchema).min(1, "Agrega al menos un producto"),
  })
  .refine((data) => data.almacenOrigenId !== data.almacenDestinoId, {
    message: "El almacén de origen y destino no pueden ser el mismo",
    path: ["almacenDestinoId"],
  });

export type TrasladoAlmacenInput = z.infer<typeof trasladoAlmacenSchema>;

const itemConsumoSchema = z.object({
  // El almacén de origen vive en la línea, no en la cabecera: un mismo
  // consumo puede repartir un mismo producto entre varios almacenes (ver
  // "Ver Productos" en consumo-almacen-form.tsx). En el flujo manual
  // (sin solicitud de despacho detrás) el formulario le pone el mismo
  // almacén elegido a todas las líneas.
  almacenOrigenId: z.string().min(1, "Selecciona el almacén"),
  skuId: z.string().min(1, "Selecciona un producto"),
  cantidad: z.coerce.number().positive("La cantidad debe ser mayor a 0"),
  unidadMedida: z.string().min(1),
  // Obligatorios solo en almacenes de categoría PESTICIDAS o FERTILIZANTES
  // (lo exige el servidor, ver crearConsumoAlmacenAction) — igual que en el
  // ingreso, acá quedan opcionales porque en los demás almacenes no aplican.
  lote: z.string().max(60).optional().or(z.literal("")),
  // Proveedor del lote del que se despacha (pedido explícito,
  // 2026-11-25) — ver mismo comentario en itemTrasladoSchema.
  proveedorId: z.string().optional().or(z.literal("")),
  fechaProduccion: z.coerce.date().optional(),
  fechaVencimiento: z.coerce.date().optional(),
  // Si esta línea atiende (total o parcialmente) un ítem de una Solicitud
  // de Despacho, de cuál — ver crearConsumoAlmacenAction.
  solicitudDespachoItemId: z.string().optional().or(z.literal("")),
  // Campo/fundo al que corresponde (pedido explícito, 2026-11-25) —
  // Obligatorio en todo consumo, EXCEPTO en un almacén de Combustible (no
  // aplica: el consumo de combustible se asocia a un vehículo, no a un
  // campo/módulo — ver validarCampoSiAplica en consumo-almacen-actions.ts,
  // que sí lo exige según la categoría real del almacén). En el flujo
  // manual se elige directo, y atendiendo una Solicitud de Despacho se
  // hereda del campo de esa misma solicitud (ver consumo-almacen-form.tsx).
  campo: z.string().trim().max(200).optional().or(z.literal("")),
});

// Sustentos adicionales del consumo (pedido explícito, 2026-12-07): además
// de la foto de evidencia de arriba (obligatoria, se incrusta en el PDF del
// consumo), se pueden adjuntar cuantos archivos se quiera — foto, PDF,
// cualquier formato — mismo patrón "Añadir sustento" ya usado en Órdenes de
// Compra (ver sustentoOrdenSchema en lib/validations/compras.ts). Opcional:
// no reemplaza la foto de evidencia, que sigue siendo obligatoria.
const sustentoConsumoSchema = z.object({
  archivo: z.string().min(1),
  nombreArchivo: z.string().min(1),
});

export const consumoAlmacenSchema = z
  .object({
    // Fecha de registro: siempre hoy, bloqueada en el formulario — igual
    // que IngresoAlmacen.fecha.
    fecha: z.coerce.date({ required_error: "La fecha es obligatoria" }),
    // A diferencia de fecha, esta sí la elige el usuario — pero nunca puede
    // ser posterior a hoy (no se pueden contabilizar consumos "a futuro").
    fechaContabilizacion: z.coerce.date({ required_error: "La fecha de contabilización es obligatoria" }),
    horaRetiro: z.string().min(1, "La hora es obligatoria"),
    // Seleccionado del catálogo RetiradorAutorizado (ver
    // lib/validations/retirador-autorizado.ts) — ya no es texto libre, el
    // combobox del formulario solo ofrece retiradores con permiso en el
    // almacén elegido.
    retiradoPor: z.string().trim().min(1, "Selecciona quién retira el material").max(150),
    retiradoPorDni: z
      .string()
      .trim()
      .regex(/^\d{8}$/, "El DNI de quien retira es obligatorio"),
    // Área de quien retira, jalada del mismo catálogo — se imprime en el
    // PDF del consumo (pedido explícito, 2026-12-07). No se vuelve a pedir
    // al usuario: la pone el combobox, por eso queda opcional acá (un
    // consumo antiguo, creado antes de este campo, no la tiene).
    retiradoPorArea: z.string().trim().max(100).optional().or(z.literal("")),
    // Solo obligatorios cuando el almacén de origen es de categoría
    // COMBUSTIBLE (lo exige el servidor, ver validarVehiculoSiAplica en
    // crearConsumoAlmacenAction) — en los demás almacenes quedan vacíos.
    vehiculoPlaca: z.string().trim().max(20).optional().or(z.literal("")),
    horometroKilometraje: z.coerce.number().min(0).optional(),
    // Rutas en Supabase Storage de la firma (PNG, capturada en un <canvas>) y
    // de la foto de evidencia del despacho — ver lib/storage.ts. Ambas
    // obligatorias: sin sustento no se puede registrar el consumo.
    firmaArchivo: z.string().min(1, "Captura la firma de quien retira el material"),
    fotoEvidenciaArchivo: z.string().min(1, "Adjunta una foto de evidencia del despacho"),
    sustentos: z.array(sustentoConsumoSchema).default([]),
    observaciones: z.string().max(500).optional().or(z.literal("")),
    items: z.array(itemConsumoSchema).min(1, "Agrega al menos un producto"),
  })
  .superRefine((data, ctx) => {
    const hoy = new Date();
    hoy.setHours(23, 59, 59, 999);
    if (data.fechaContabilizacion > hoy) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "La fecha de contabilización no puede ser posterior a hoy",
        path: ["fechaContabilizacion"],
      });
    }
  });

export type ConsumoAlmacenInput = z.infer<typeof consumoAlmacenSchema>;
