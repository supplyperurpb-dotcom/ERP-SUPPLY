// Catálogo de Ingreso Industrial Planta (descarte de planta): a diferencia de Ingreso de
// Materia Prima, aquí la variedad no depende de un módulo (no aplica), así
// que se ofrece como lista plana con todas las variedades del fundo.
export const VARIEDADES_INDUSTRIAL = ["ARANA", "RAYMI", "ROSITA", "CASCADE", "BREEZE"] as const;

// Tipos de producto elegibles en Ingreso Industrial Planta y en la
// separación de tarjas (pedido explícito, 2026-12-02: antes quedaba fijo
// en "Descarte Planta", ahora el usuario puede reclasificar parte como
// Desmedro).
export const TIPOS_PRODUCTO_INDUSTRIAL = ["Descarte Planta", "Desmedro"] as const;
export const TIPO_PRODUCTO_DESCARTE_PLANTA = "Descarte Planta" as const;
