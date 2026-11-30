// Colores fijos para los recuadros (badges) de Mercado y Etiqueta del
// Dashboard de Liquidaciones (pedido explícito, 2026-11-30): mismo color
// que el mockup aprobado (USA/Europa/Canadá/Asia) asignado a los códigos
// reales de mercado (DOTA/DEMEA/DHK/DOC), más las etiquetas de empaque
// (JB/YL/S&C/SB). Independiente de COLOR_SEMANTICO (colores.ts de
// dashboard-exportaciones): esa paleta es para los GRÁFICOS de ese otro
// dashboard y no se toca acá.

const COLOR_BADGE_MERCADO: Record<string, string> = {
  DOTA: "#1F3A5F", // mismo azul marino del badge "USA" del mockup
  DEMEA: "#0F766E", // mismo verde/teal del badge "Europa"
  DHK: "#16A34A", // mismo verde del badge "Canadá"
  DOC: "#14B8A6", // mismo turquesa claro del badge "Asia"
};

const COLOR_BADGE_ETIQUETA: Record<string, string> = {
  // Mismo azul marino que usaban (antes de este cambio) todas las barras
  // de DimensionBreakdownChart — pedido explícito: JB toma ese mismo azul.
  JB: "#1F3A5F",
  YL: "#D9B64E", // Amarillo
  "S&C": "#7C3AED", // Morado
  SB: "#0F766E", // mismo verde que Europa/DEMEA
};

// Mercado/etiqueta nuevos que todavía no tengan un color asignado acá
// caen en este gris neutro, en vez de romper o quedar sin estilo.
const COLOR_BADGE_DEFECTO = "#64748B";

export function colorBadgeMercado(mercado: string): string {
  return COLOR_BADGE_MERCADO[mercado] ?? COLOR_BADGE_DEFECTO;
}

export function colorBadgeEtiqueta(etiqueta: string): string {
  return COLOR_BADGE_ETIQUETA[etiqueta] ?? COLOR_BADGE_DEFECTO;
}
