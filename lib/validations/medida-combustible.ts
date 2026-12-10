import { z } from "zod";

export const medidaCombustibleSchema = z.object({
  almacenId: z.string().min(1, "Selecciona el almacén de combustible"),
  fechaContabilizacion: z.coerce.date({ required_error: "La fecha de contabilización es obligatoria" }),
  medidaCm: z.coerce.number().positive("La medida debe ser mayor a 0"),
});

export type MedidaCombustibleInput = z.infer<typeof medidaCombustibleSchema>;
