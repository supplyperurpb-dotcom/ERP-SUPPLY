import { prisma } from "@/lib/db/prisma";
import type { TipoListaCodigo } from "@/lib/constants/listas";

// Nombres de los valores activos de una lista, en el orden en que deben
// ofrecerse en un <Select> (por `orden`, luego alfabético).
export async function obtenerValoresActivos(tipo: TipoListaCodigo): Promise<string[]> {
  const valores = await prisma.listaValor.findMany({
    where: { tipo, activo: true },
    orderBy: [{ orden: "asc" }, { nombre: "asc" }],
  });
  return valores.map((v) => v.nombre);
}

export interface CampoCostos {
  campo: string;
  modulos: string[];
}

// Valores activos de MODULOS_COSTOS agrupados por Campo (pedido explícito,
// 2026-12-03: el selector de "Campo" en cada formulario, fuera de Acopio,
// pasa a ser 2 controles — Campo y Módulo(s) — en vez de un solo texto. Ver
// CampoModuloSelector en components/shared/campo-modulo-selector.tsx.
export async function obtenerCamposCostosAgrupados(): Promise<CampoCostos[]> {
  const valores = await prisma.listaValor.findMany({
    where: { tipo: "MODULOS_COSTOS", activo: true },
    orderBy: [{ orden: "asc" }, { nombre: "asc" }],
  });
  const porCampo = new Map<string, string[]>();
  for (const v of valores) {
    const campo = v.campo ?? v.nombre;
    if (!porCampo.has(campo)) porCampo.set(campo, []);
    if (v.modulo) porCampo.get(campo)!.push(v.modulo);
  }
  return [...porCampo.entries()].map(([campo, modulos]) => ({ campo, modulos }));
}
