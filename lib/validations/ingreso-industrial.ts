import { z } from "zod";
import { TIPOS_PRODUCTO_INDUSTRIAL } from "@/lib/constants/industrial";

// Línea de pesaje de Ingreso Industrial Planta: sin módulo/turno/formato (no
// aplican al descarte de planta). El resto replica palletFormSchema de
// Ingreso de Materia Prima — ver lib/validations/ingreso-fruta.ts.
export const palletIndustrialFormSchema = z.object({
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
  // Dato de referencia (guía de remisión del transportista) para comparar
  // contra lo pesado en Acopio — opcional, no entra en ningún cálculo
  // (pedido explícito, 2026-12-02). 0 se trata como "no ingresado".
  pesoNetoGrKg: z.coerce.number().nonnegative("No puede ser negativo").optional(),
  palletAsignado: z.string().min(1, "Asigna esta línea a un pallet (nuevo o existente)"),
});

export type PalletIndustrialFormInput = z.infer<typeof palletIndustrialFormSchema>;

export const ingresoIndustrialSchema = z.object({
  horaIngreso: z.string().min(1, "La hora de recepción es obligatoria").max(10),
  placaTransporte: z.string().min(1, "La placa del vehículo es obligatoria").max(20),
  conductor: z.string().min(1, "Selecciona el conductor").max(150),
  numeroGuiaRemision: z.string().min(1, "El número de guía de remisión es obligatorio").max(50),
  guiaRemisionArchivo: z.string().min(1, "Adjunta la guía de remisión (foto o PDF)"),
  observaciones: z.string().max(500).optional().or(z.literal("")),
  pallets: z.array(palletIndustrialFormSchema).min(1, "Agrega al menos una línea de pesaje"),
});

export type IngresoIndustrialInput = z.infer<typeof ingresoIndustrialSchema>;
