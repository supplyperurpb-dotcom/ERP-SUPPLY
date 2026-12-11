import { z } from "zod";

// Dentro de la subfamilia Combustibles hay también lubricantes y envases
// (SERAPHIN, GALONERA) que no son combustible medible en el tanque —
// pedido explícito, 2026-12-10: la lista de "Medida Combustible" se acota
// solo a estos 2 códigos reales.
export const CODIGOS_COMBUSTIBLE_MEDIBLES = ["SUCO0001", "SUCO0002"] as const;

const sustentoMedidaCombustibleSchema = z.object({
  archivo: z.string().min(1),
  nombreArchivo: z.string().min(1),
});

export const medidaCombustibleSchema = z.object({
  almacenId: z.string().min(1, "Selecciona el almacén de combustible"),
  skuId: z.string().min(1, "Selecciona el producto"),
  fechaContabilizacion: z.coerce.date({ required_error: "La fecha de contabilización es obligatoria" }),
  medidaCm: z.coerce.number().positive("La medida debe ser mayor a 0"),
  // Hora de registro ("HH:MM"), capturada y bloqueada en el formulario —
  // igual que ConsumoAlmacen.horaRetiro. Nunca se recalcula en el servidor:
  // Vercel corre en UTC, así que horaLocalAhora() ahí daría la hora UTC en
  // vez de la de Perú (bug real, 2026-12-11: la "Hora" guardada quedaba 5
  // horas adelantada de "Fecha de registro", que sí se formatea en
  // America/Lima).
  hora: z.string().min(1, "La hora es obligatoria"),
  sustentos: z.array(sustentoMedidaCombustibleSchema).default([]),
});

export type MedidaCombustibleInput = z.infer<typeof medidaCombustibleSchema>;
