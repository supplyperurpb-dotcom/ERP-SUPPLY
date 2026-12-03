// Catálogos editables desde Logística > Listas. Cada entrada acá es un
// tipo de lista con su slug de URL (/logistica/listas/[slug]) y el nombre
// que se le muestra al usuario. Para agregar una lista nueva: sumar el
// valor al enum TipoLista (prisma/schema.prisma) y una entrada aquí — la
// UI (tiles + tabla) es genérica y no necesita más cambios.
export const TIPOS_LISTA = [
  { tipo: "CENTRO_COSTO", slug: "centro-costos", nombre: "Centro de costos", nombreSingular: "centro de costo" },
  // CAMPO queda sin uso en ningún formulario (reemplazado por
  // MODULOS_COSTOS, pedido explícito 2026-12-03) pero se mantiene en el
  // enum y en esta lista: nunca se borra un catálogo, por si algún
  // documento viejo necesita consultarlo.
  { tipo: "CAMPO", slug: "campos", nombre: "Campo / Fundo", nombreSingular: "campo" },
  { tipo: "CONDICION_PAGO", slug: "condiciones-pago", nombre: "Condición de pago", nombreSingular: "condición de pago" },
  { tipo: "MODULOS_COSTOS", slug: "modulos-costos", nombre: "Módulos Costos", nombreSingular: "módulo/costo" },
] as const;

export type TipoListaCodigo = (typeof TIPOS_LISTA)[number]["tipo"];

export function configTipoLista(slug: string) {
  return TIPOS_LISTA.find((t) => t.slug === slug);
}
