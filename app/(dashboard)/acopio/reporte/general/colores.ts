// Paleta propia del Dashboard de Gestión de Cosecha (pedido explícito,
// 2026-12-07, con imagen de referencia): verde oscuro y verde turquesa
// como colores principales, azul intenso solo para las columnas "KG
// Harvest" del gráfico principal. Separada de comex/dashboard-exportaciones
// porque esa paleta es para otro dashboard (facturación/liquidaciones) con
// su propia identidad de color — no se tocó.

export const COLOR_KG_HARVEST = "#2563EB"; // azul intenso (columnas)
export const COLOR_KG_BUDGET = "#15803D"; // verde oscuro (área)
export const COLOR_KG_OCT = "#86EFAC"; // verde claro (área)

export const COLOR_TURQUESA = "#0D9488"; // barras de rendimiento por variedad
export const COLOR_PISTA_BARRA = "#374151"; // "pista" gris oscuro detrás de cada barra

export const COLOR_EVOLUCION_NACIONAL = "#15803D"; // línea + puntos

// Mismo tipo que PaletaTarjeta de comex/dashboard-exportaciones/colores.ts
// (KPICard solo lee `titulo`, ver components/ui/cards/kpi-card.tsx).
export type PaletaTarjetaKPI = { titulo: string };

export const PALETA_TOTAL_COSECHADO: PaletaTarjetaKPI = { titulo: "#166534" };
export const PALETA_KG_APROVECHABLE: PaletaTarjetaKPI = { titulo: "#0D9488" };
export const PALETA_KG_NACIONAL: PaletaTarjetaKPI = { titulo: "#5B7A9D" };
export const PALETA_RENDIMIENTO: PaletaTarjetaKPI = { titulo: "#2563EB" };
