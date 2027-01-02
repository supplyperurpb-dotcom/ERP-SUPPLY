import { createClient } from "@vercel/edge-config";

// ZAVIA ACCESS — ver DISENO_SISTEMA_ZAVIA_ACCESS.md (no versionado). El
// producto se llamaba "Edge Config" y Vercel lo renombró a "Global Config"
// (confirmado en vercel.com/docs/global-config, 2026-11-08) — el paquete
// npm sigue siendo @vercel/edge-config (compatible) y la variable de
// entorno de lectura sigue siendo EDGE_CONFIG salvo que el proyecto ya use
// el nombre nuevo GLOBAL_CONFIG (el SDK revisa ambas). Es la fuente de
// verdad de qué IP está autorizada y hasta cuándo: se lee en cada request
// desde el Middleware (lectura ~ms, sin tocar la base de datos) y se
// escribe desde las rutas /api/zavia-access/* vía la API REST de Vercel
// (api.vercel.com/v1/global-config/..., confirmado contra la documentación
// oficial, no inventado).
//
// Se guarda todo bajo una sola key ("ips") como un mapa { [ip]: Entrada } en
// vez de una key por IP — así una lectura trae la lista completa sin tener
// que enumerar keys, y el límite de 10,000 items de Global Config no aplica
// a "una IP por item" sino al tamaño del mapa completo (muy por debajo del
// límite de 1 MB para la cantidad de IPs que maneja esta app).
const GLOBAL_CONFIG_KEY = "zavia_access_ips";

export type EntradaIpAutorizada = {
  // null = no vence nunca (uso exclusivo de la IP permanente de oficina).
  expiraEn: string | null;
  // true = no se puede revocar desde la API remota (solo editando el
  // Global Config a mano desde el dashboard de Vercel) — ver §5.1 del diseño.
  protegida?: boolean;
  etiqueta?: string;
};

type MapaIpsAutorizadas = Record<string, EntradaIpAutorizada>;

// El paquete @vercel/edge-config (v1.x) todavía solo busca
// process.env.EDGE_CONFIG por defecto (el soporte de GLOBAL_CONFIG como
// nombre preferido es más nuevo que esta versión) — se arma el cliente a
// mano con cualquiera de las dos variables en vez de usar el `get()` global
// del paquete, que ignoraría GLOBAL_CONFIG.
function conectarClienteLectura() {
  const connectionString = process.env.GLOBAL_CONFIG ?? process.env.EDGE_CONFIG;
  if (!connectionString) return null;
  return createClient(connectionString);
}

export async function leerIpsAutorizadas(): Promise<MapaIpsAutorizadas> {
  const cliente = conectarClienteLectura();
  if (!cliente) return {};
  const mapa = await cliente.get<MapaIpsAutorizadas>(GLOBAL_CONFIG_KEY);
  return mapa ?? {};
}

export function ipEstaVigente(entrada: EntradaIpAutorizada | undefined, ahora = new Date()): boolean {
  if (!entrada) return false;
  if (entrada.expiraEn === null) return true;
  return new Date(entrada.expiraEn) > ahora;
}

// Requiere VERCEL_API_TOKEN (Access Token del equipo/proyecto) y el id del
// store, extraído de la propia connection string EDGE_CONFIG/GLOBAL_CONFIG
// (formato "https://global-config.vercel.com/<id>?token=..." o, en stores
// más viejos, "https://edge-config.vercel.com/<id>?token=..." — en ambos
// casos el id es el primer segmento del path). Solo se usa desde las rutas
// administrativas (/api/zavia-access/*), nunca desde el Middleware, que
// solo necesita leer.
function idDesdeConnectionString(): string {
  const connectionString = process.env.GLOBAL_CONFIG ?? process.env.EDGE_CONFIG;
  if (!connectionString) {
    throw new Error(
      "Falta la variable de entorno EDGE_CONFIG/GLOBAL_CONFIG (conectar el Global Config Store al proyecto en Vercel)."
    );
  }
  const id = new URL(connectionString).pathname.replace(/^\//, "");
  if (!id) throw new Error("No se pudo extraer el id del Global Config desde la connection string.");
  return id;
}

function requerirToken(): string {
  const token = process.env.VERCEL_API_TOKEN;
  if (!token) {
    throw new Error(
      "Falta la variable de entorno VERCEL_API_TOKEN (Access Token de Vercel para escribir en Global Config)."
    );
  }
  return token;
}

async function escribirMapaIps(mapa: MapaIpsAutorizadas): Promise<void> {
  const token = requerirToken();
  const globalConfigId = idDesdeConnectionString();

  const respuesta = await fetch(`https://api.vercel.com/v1/global-config/${globalConfigId}/items`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      items: [{ operation: "upsert", key: GLOBAL_CONFIG_KEY, value: mapa }],
    }),
  });

  if (!respuesta.ok) {
    const detalle = await respuesta.text().catch(() => "");
    throw new Error(`No se pudo actualizar Global Config (${respuesta.status}): ${detalle}`);
  }
}

// Lee el mapa actual DIRECTO de la API de Vercel (bypassa el caché de CDN
// que usa la lectura normal del SDK) antes de modificarlo, para no pisar en
// una sola escritura entradas agregadas por otra autorización concurrente.
async function leerMapaFrescoParaEscritura(): Promise<MapaIpsAutorizadas> {
  const token = requerirToken();
  const globalConfigId = idDesdeConnectionString();

  const respuesta = await fetch(`https://api.vercel.com/v1/global-config/${globalConfigId}/items`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!respuesta.ok) {
    const detalle = await respuesta.text().catch(() => "");
    throw new Error(`No se pudo leer Global Config antes de escribir (${respuesta.status}): ${detalle}`);
  }
  // La respuesta es un ARRAY de items ({key, value, ...}), no un mapa plano
  // — confirmado contra la API real (no documentado con ejemplo en la
  // página oficial, que solo muestra el shape del endpoint de lectura en
  // global-config.vercel.com, distinto de este).
  const items = (await respuesta.json()) as Array<{ key: string; value: unknown }>;
  const item = items.find((i) => i.key === GLOBAL_CONFIG_KEY);
  return (item?.value as MapaIpsAutorizadas | undefined) ?? {};
}

export type ResultadoAutorizarIp = { escrita: boolean; yaPermanente: boolean };

// Nunca debe pisar una entrada `protegida: true` (la IP permanente de
// oficina) con una autorización temporal — si alguien llama a /autorizar
// estando físicamente conectado desde esa IP, antes esto la convertía en una
// entrada de 4 horas, perdiendo `protegida`/`etiqueta` en silencio (hallazgo
// de la auditoría de ZAVIA ACCESS, corregido acá: ver
// edge-config.test.ts "no sobrescribe una IP protegida").
export async function autorizarIp(ip: string, entrada: EntradaIpAutorizada): Promise<ResultadoAutorizarIp> {
  const mapa = await leerMapaFrescoParaEscritura();
  if (mapa[ip]?.protegida) {
    return { escrita: false, yaPermanente: true };
  }
  mapa[ip] = entrada;
  await escribirMapaIps(mapa);
  return { escrita: true, yaPermanente: false };
}

// Devuelve false sin lanzar si la IP no existía o estaba protegida (el
// caller decide qué responder); solo lanza ante un error real de Vercel.
export async function revocarIp(ip: string): Promise<boolean> {
  const mapa = await leerMapaFrescoParaEscritura();
  const entrada = mapa[ip];
  if (!entrada || entrada.protegida) return false;
  delete mapa[ip];
  await escribirMapaIps(mapa);
  return true;
}
