// Configuración del efecto de nieve navideña (ver components/shared/snowfall-effect.tsx).
// Para apagarlo o ajustar la temporada no hace falta tocar el componente:
// - "activo" en false lo desactiva de inmediato, sin importar la fecha.
// - Fuera del rango [fechaInicio, fechaFin] tampoco se activa nada (ya cubre el
//   apagado automático después del 31 de diciembre).
export const CONFIG_EFECTO_NIEVE = {
  activo: true,
  fechaInicio: "2026-12-01",
  fechaFin: "2026-12-31",
};
