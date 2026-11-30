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

// Pedido explícito, 2026-11-30: en "Por formato", algunos formatos toman
// el mismo color que ya tiene su etiqueta equivalente (ver
// COLOR_BADGE_ETIQUETA) — "12 x 18 Oz" no se pidió, queda en el gris por
// defecto.
const COLOR_BADGE_FORMATO: Record<string, string> = {
  "11 oz SB": "#0F766E", // mismo verde que SB
  "12 x 1 Dry Pint": "#D9B64E", // mismo amarillo que YL
  "4.4 oz": "#1F3A5F", // mismo azul que JB
  "8x300g": "#7C3AED", // mismo morado que S&C
};

// Pedido explícito, 2026-12-01: colores de Variedad, usados en "Por
// variedad" de Liquidaciones y Embarques.
const COLOR_BADGE_VARIEDAD: Record<string, string> = {
  ROSITA: "#1F3A5F", // mismo azul marino que DOTA/JB
  RAYMI: "#14B8A6", // mismo turquesa que DOC
  ARANA: "#16A34A", // mismo verde que DHK
  CASCADE: "#D97706", // naranja
  BREEZE: "#7C3AED", // mismo morado que S&C
};

// Mercado/etiqueta/formato/variedad nuevos que todavía no tengan un color
// asignado acá caen en este gris neutro, en vez de romper o quedar sin
// estilo.
const COLOR_BADGE_DEFECTO = "#64748B";

export function colorBadgeMercado(mercado: string): string {
  return COLOR_BADGE_MERCADO[mercado] ?? COLOR_BADGE_DEFECTO;
}

export function colorBadgeEtiqueta(etiqueta: string): string {
  return COLOR_BADGE_ETIQUETA[etiqueta] ?? COLOR_BADGE_DEFECTO;
}

export function colorBadgeFormato(formato: string): string {
  return COLOR_BADGE_FORMATO[formato] ?? COLOR_BADGE_DEFECTO;
}

export function colorBadgeVariedad(variedad: string): string {
  return COLOR_BADGE_VARIEDAD[variedad] ?? COLOR_BADGE_DEFECTO;
}
