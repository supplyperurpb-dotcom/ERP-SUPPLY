// Tipo de Agroquímico/Fertilizante/Ósmosis: define el prefijo de 2 letras
// del código (AG/FE/OS + correlativo de 6 dígitos — no depende de la
// subfamilia).
export const TIPOS_AGROQUIMICO = [
  { valor: "AGROQUIMICO", nombre: "Agroquímico", prefijo: "AG" },
  { valor: "FERTILIZANTE", nombre: "Fertilizante", prefijo: "FE" },
  { valor: "OSMOSIS", nombre: "Ósmosis", prefijo: "OS" },
] as const;

export type TipoAgroquimicoCodigo = (typeof TIPOS_AGROQUIMICO)[number]["valor"];

// No es un campo aparte en el modelo Sku: para un SKU de categoría
// "Agroquímicos, Fertilizantes y Ósmosis", el tipo está codificado en el
// prefijo de su código (ver TIPOS_AGROQUIMICO) — se usa p. ej. para la
// restricción por Área en Solped (ver skuPermitidoParaAreaSolped en
// lib/constants/compras.ts).
export function tipoAgroquimicoDeCodigo(codigo: string): TipoAgroquimicoCodigo | null {
  const c = codigo.startsWith("NV") ? codigo.slice(2) : codigo;
  const encontrado = TIPOS_AGROQUIMICO.find((t) => c.startsWith(t.prefijo));
  return encontrado?.valor ?? null;
}

// Clasificación: orgánico o convencional.
export const CLASIFICACIONES_AGROQUIMICO = ["Orgánico", "Convencional"] as const;

// Unidades de medida permitidas para Agroquímicos, Fertilizantes y Ósmosis
// (subconjunto del catálogo SUNAT compartido en lib/validations/sku.ts).
export const UNIDADES_MEDIDA_AGROQUIMICO = [
  { codigo: "LT", nombre: "Litro" },
  { codigo: "KG", nombre: "Kilogramo" },
  { codigo: "UND", nombre: "Unidad" },
] as const;

// ---------------------------------------------------------------------
// A qué categoría de almacén general (AlmacenCategoriaGeneral) queda
// restringido cada código, según su tipo — se usa al ingresar, trasladar o
// consumir (ver validarOrigen/validarCategoriaExclusivaSiAplica en
// lib/actions/ingreso-almacen-actions.ts, traslado-almacen-actions.ts y
// consumo-almacen-actions.ts) para impedir que un código entre, salga o se
// mueva hacia un almacén que no le corresponde:
//   - Agroquímicos (AG/NVAG)                      -> Pesticidas
//   - Fertilizantes (FE/NVFE)                      -> Fertilizantes
//   - Ósmosis (OS/NVOS)                            -> Pesticidas, salvo que
//     sea un filtro o cartucho (no tienen subfamilia propia, se
//     reconocen por la descripción) -> esos van a Suministros
//   - Suministros (SU/NVSU)                        -> Suministros, salvo
//     subfamilia Combustibles Y sea el combustible en sí (Gasohol/Diesel,
//     ver esCombustibleReal) -> Combustible (otros códigos de esa
//     subfamilia, como galoneras o aceite, van a Suministros igual que
//     cualquier otro SU), subfamilia Embalaje (ver
//     SUBFAMILIA_MATERIALES_EMPAQUE_SKU) -> Empaques
// null = sin restricción (Servicios).
// ---------------------------------------------------------------------
export const ETIQUETA_CATEGORIA_ALMACEN: Record<string, string> = {
  PESTICIDAS: "Pesticidas",
  FERTILIZANTES: "Fertilizantes",
  COMBUSTIBLE: "Combustible",
  SUMINISTROS: "Suministros",
  EMPAQUES: "Empaques",
};

// Prefijo del código de cada almacén según su categoría (pedido explícito
// del usuario, 2026-11-12) — ver siguienteNumero en crearAlmacenAction:
// cada categoría lleva su propio correlativo (APES1, APES2... AEMP1,
// AEMP2...), ya no un correlativo único "ALM-0001" compartido por todos.
export const PREFIJO_CODIGO_ALMACEN_POR_CATEGORIA: Record<string, string> = {
  PESTICIDAS: "APES",
  FERTILIZANTES: "AFER",
  COMBUSTIBLE: "ACOM",
  SUMINISTROS: "ASUM",
  EMPAQUES: "AEMP",
};

// Subfamilia de Suministros que agrupa los materiales de empaque — no es
// una categoría de SKU aparte (ver Logística > Listas > Categorías, familia
// Suministros).
export const SUBFAMILIA_MATERIALES_EMPAQUE_SKU = "Embalaje";

function esFiltroOCartuchoOsmosis(descripcion: string): boolean {
  return /FILTRO|CARTUCHO/i.test(descripcion);
}

// Dentro de la subfamilia "Combustibles" (Suministros), solo el combustible
// en sí (Gasohol Premium, Gasohol Regular, Diesel) debe quedar exclusivo
// del Almacén Combustible — pedido explícito, 2026-12-16: antes CUALQUIER
// código de esa subfamilia quedaba atado a Combustible, lo que bloqueaba
// accesorios como galoneras o aceite (p. ej. "GALONERA BLACKSMIT 20LT",
// "SERAPHIN 5 GALONES") que en realidad se ingresan y consumen desde
// Suministros. El resto de esos accesorios cae al "SUMINISTROS" genérico
// más abajo, como cualquier otro código SU sin subfamilia especial.
function esCombustibleReal(descripcion: string): boolean {
  return /GASOHOL|DIESEL/i.test(descripcion);
}

// Excepción puntual (pedido explícito, 2026-12-09): GRAPA TIPO PIÑA se
// maneja e ingresa/consume/traslada desde Almacén Suministros, no desde
// Empaques, aunque su subfamilia siga siendo "Embalaje" igual que el resto
// de materiales de empaque — a diferencia de esos, esta grapa no es
// exclusiva de la planta de empaque.
// SUEM0001 (Stretch Film 18" Transparente) se suma por el mismo motivo
// (pedido explícito, 2026-12-18): se maneja e ingresa/consume/traslada
// desde Almacén Suministros, no desde Empaques, igual que el stock ya
// reubicado en Almacén Suministros Achirana.
// SUEM0060 (Precinto de seguridad anguila JR plástico 280mm) se suma por el
// mismo motivo (pedido explícito, 2027-01-02): su stock ya se trasladó de
// Almacén Empaques Achirana a Almacén Suministros Achirana (corrección de
// ubicación, ver TA-0006), y debe poder consumirse desde ahí.
const CODIGOS_SUMINISTROS_AUNQUE_SEAN_EMBALAJE = ["SUEM0029", "SUEM0001", "SUEM0060"];

export function categoriaAlmacenExigidaPorSku(sku: { codigo: string; descripcion: string; subfamilia: string }): string | null {
  if (CODIGOS_SUMINISTROS_AUNQUE_SEAN_EMBALAJE.includes(sku.codigo)) return "SUMINISTROS";
  const codigo = sku.codigo.startsWith("NV") ? sku.codigo.slice(2) : sku.codigo;
  if (codigo.startsWith("AG")) return "PESTICIDAS";
  if (codigo.startsWith("FE")) return "FERTILIZANTES";
  if (codigo.startsWith("OS")) return esFiltroOCartuchoOsmosis(sku.descripcion) ? "SUMINISTROS" : "PESTICIDAS";
  if (codigo.startsWith("SU")) {
    if (sku.subfamilia === "Combustibles" && esCombustibleReal(sku.descripcion)) return "COMBUSTIBLE";
    if (sku.subfamilia === SUBFAMILIA_MATERIALES_EMPAQUE_SKU) return "EMPAQUES";
    return "SUMINISTROS";
  }
  return null;
}
