// Cálculo de stock (galones) a partir de la medida física (cm), pedido
// explícito 2026-12-11: cada tanque de combustible tiene una geometría
// distinta y por lo tanto una fórmula distinta. Compartido entre el
// formulario (cálculo en vivo) y la Server Action (cálculo real al
// guardar) para que nunca queden desincronizados.
import { CODIGOS_COMBUSTIBLE_MEDIBLES } from "@/lib/validations/medida-combustible";

// 1 galón US = 3.785411784 litros = 3785.411784 cm³.
const CM3_POR_GALON_US = 3785.411784;

// Tanque de Diésel (SUCO0001): rectangular.
const TANQUE_DIESEL = {
  anchoCm: 120.3,
  largoCm: 317.5,
  altoCm: 120.5, // = medida máxima
};

// Tanque de Gasohol (SUCO0002): cilíndrico horizontal, cabezales planos.
const TANQUE_GASOHOL = {
  radioCm: 38.1,
  diametroCm: 76.2, // = medida máxima
  longitudCm: 241.4,
};

export function medidaMaximaCm(codigoSku: string): number | null {
  if (codigoSku === CODIGOS_COMBUSTIBLE_MEDIBLES[0]) return TANQUE_DIESEL.altoCm;
  if (codigoSku === CODIGOS_COMBUSTIBLE_MEDIBLES[1]) return TANQUE_GASOHOL.diametroCm;
  return null;
}

export function nombreCortoCombustible(codigoSku: string): string {
  if (codigoSku === CODIGOS_COMBUSTIBLE_MEDIBLES[0]) return "Diésel";
  if (codigoSku === CODIGOS_COMBUSTIBLE_MEDIBLES[1]) return "Gasohol";
  return "";
}

// Devuelve null si el código de combustible no tiene fórmula definida.
export function calcularGalonesPorMedida(codigoSku: string, medidaCm: number): number | null {
  if (!Number.isFinite(medidaCm)) return null;
  const max = medidaMaximaCm(codigoSku);
  if (max === null) return null;
  const h = Math.min(Math.max(medidaCm, 0), max);

  if (codigoSku === CODIGOS_COMBUSTIBLE_MEDIBLES[0]) {
    const { anchoCm, largoCm } = TANQUE_DIESEL;
    return (anchoCm * largoCm * h) / CM3_POR_GALON_US;
  }

  // Gasohol: área del segmento circular × longitud del tanque.
  const { radioCm: r, longitudCm: l } = TANQUE_GASOHOL;
  const cosArg = Math.min(1, Math.max(-1, (r - h) / r));
  const sqrtArg = Math.max(0, 2 * r * h - h * h);
  const areaCm2 = r * r * Math.acos(cosArg) - (r - h) * Math.sqrt(sqrtArg);
  return (areaCm2 * l) / CM3_POR_GALON_US;
}
