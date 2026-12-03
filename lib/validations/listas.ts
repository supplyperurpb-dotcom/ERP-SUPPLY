import { z } from "zod";
import { TIPOS_LISTA, type TipoListaCodigo } from "@/lib/constants/listas";

const TIPOS = TIPOS_LISTA.map((t) => t.tipo) as [TipoListaCodigo, ...TipoListaCodigo[]];

// campo/modulo solo los usa MODULOS_COSTOS (ver ListaValor en
// prisma/schema.prisma): el cliente arma `nombre` combinándolos antes de
// enviarlo, esto solo guarda las 2 partes para poder reeditarlas por
// separado.
export const crearListaValorSchema = z.object({
  tipo: z.enum(TIPOS, { required_error: "Tipo de lista inválido" }),
  nombre: z.string().trim().min(1, "El nombre es obligatorio").max(100),
  campo: z.string().trim().max(100).optional(),
  modulo: z.string().trim().max(100).optional(),
});

export type CrearListaValorInput = z.infer<typeof crearListaValorSchema>;

export const renombrarListaValorSchema = z.object({
  id: z.string().min(1),
  nombre: z.string().trim().min(1, "El nombre es obligatorio").max(100),
  campo: z.string().trim().max(100).optional(),
  modulo: z.string().trim().max(100).optional(),
});

export type RenombrarListaValorInput = z.infer<typeof renombrarListaValorSchema>;
