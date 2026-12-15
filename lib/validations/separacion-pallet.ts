import { z } from "zod";
import { TIPOS_PRODUCTO_INDUSTRIAL } from "@/lib/constants/industrial";

// Línea del formulario de "Separar tarja": mismas reglas de campo que
// palletIndustrialFormSchema (ver lib/validations/ingreso-industrial.ts),
// sin atarse a un Ingreso (no hay camión en una separación).
export const separacionLineaFormSchema = z.object({
  variedad: z.string().min(1, "La variedad es obligatoria").max(50),
  fechaCosecha: z.coerce.date({ invalid_type_error: "Ingresa la fecha de cosecha" }),
  tipoProducto: z.enum(TIPOS_PRODUCTO_INDUSTRIAL, { errorMap: () => ({ message: "Selecciona el tipo de producto" }) }),
  tipoBandejaId: z.string().min(1, "Selecciona el tipo de bandeja"),
  tipoPalletId: z.string().optional().or(z.literal("")),
  cantidadBandejas: z.coerce
    .number({ invalid_type_error: "Ingresa la cantidad de bandejas" })
    .int("Debe ser un número entero")
    .positive("Debe ser mayor a 0"),
  pesoBrutoTotalKg: z.coerce
    .number({ invalid_type_error: "Ingresa el peso bruto" })
    .positive("Debe ser mayor a 0"),
  // Pedido explícito, 2026-12-15: una separación de tarja ya no puede
  // añadir a un pallet existente, solo crear uno nuevo -- a diferencia de
  // Ingreso Industrial, que sigue permitiendo ambos (ver
  // lib/validations/ingreso-industrial.ts).
  palletAsignado: z
    .string()
    .min(1, "Crea un pallet nuevo para esta línea")
    .refine((v) => v.startsWith("nuevo:"), "Esta línea debe crear un pallet nuevo"),
});

export type SeparacionLineaFormInput = z.infer<typeof separacionLineaFormSchema>;

export const separacionPalletSchema = z.object({
  lineas: z.array(separacionLineaFormSchema).min(1, "Agrega al menos una línea"),
});

export type SeparacionPalletInput = z.infer<typeof separacionPalletSchema>;
