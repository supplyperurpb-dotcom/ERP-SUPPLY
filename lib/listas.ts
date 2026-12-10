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

// Valores de MODULOS_COSTOS agrupados por Campo (pedido explícito,
// 2026-12-03: el selector de "Campo" en cada formulario, fuera de Acopio,
// pasa a ser 2 controles — Campo y Módulo(s) — en vez de un solo texto. Ver
// CampoModuloSelector en components/shared/campo-modulo-selector.tsx.
// `soloActivos=false` trae también los desactivados: lo usa el historial de
// Movimientos (ver calcularMovimientosGlobal) para poder separar campo/
// módulo de consumos antiguos aunque ese valor ya no se ofrezca hoy.
export async function obtenerCamposCostosAgrupados(soloActivos = true): Promise<CampoCostos[]> {
  const valores = await prisma.listaValor.findMany({
    where: { tipo: "MODULOS_COSTOS", ...(soloActivos && { activo: true }) },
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

// Arma/separa el texto único que se guarda en el campo "campo" de cada
// línea (ej. SolicitudPedidoItem.campo) a partir de Campo + Módulo(s)
// elegidos por separado — pedido explícito, 2026-12-03: "Achirana" con M01
// y M03 marcados se guarda como "Achirana M01, M03"; un campo sin módulos
// (ej. Packing) se guarda solo como "Packing". No hay cambio de esquema:
// sigue siendo el mismo string de siempre, solo cambia cómo se arma.
export function combinarCampoModulo(campo: string, modulos: string[]): string {
  if (!campo) return "";
  if (modulos.length === 0) return campo;
  return `${campo} ${modulos.join(", ")}`;
}

export function separarCampoModulo(valor: string, camposCostos: CampoCostos[]): { campo: string; modulos: string[] } {
  // Vacío (línea nueva, sin elegir todavía) o un texto que no calza con
  // ningún Campo conocido: no se fuerza una preselección — el <Select>
  // de Campo se muestra vacío (placeholder), igual que el <Select> plano
  // que reemplaza.
  if (!valor) return { campo: "", modulos: [] };
  // Los campos más largos primero: "San Antonio" no debe quedar opacado
  // por un prefijo más corto de otro campo.
  const ordenados = [...camposCostos].sort((a, b) => b.campo.length - a.campo.length);
  for (const c of ordenados) {
    if (valor === c.campo) return { campo: c.campo, modulos: [] };
    if (valor.startsWith(`${c.campo} `)) {
      const resto = valor.slice(c.campo.length + 1).trim();
      const modulos = resto
        .split(",")
        .map((m) => m.trim())
        .filter((m) => c.modulos.includes(m));
      return { campo: c.campo, modulos };
    }
  }
  return { campo: "", modulos: [] };
}
