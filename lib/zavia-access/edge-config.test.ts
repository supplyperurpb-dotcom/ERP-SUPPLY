import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { autorizarIp, ipEstaVigente, revocarIp, type EntradaIpAutorizada } from "./edge-config";

const FETCH_ORIGINAL = global.fetch;
const IP_OFICINA = "138.84.38.225";
const IP_REMOTA = "38.187.11.43";

type MapaPrueba = Record<string, EntradaIpAutorizada>;

// Simula la API real de Vercel: GET .../items devuelve un ARRAY de
// {key, value}, PATCH .../items aplica la escritura — ver la nota en
// leerMapaFrescoParaEscritura() sobre esta forma de respuesta, confirmada
// contra la API real (no documentada con ejemplo).
function mockearFetch(mapaInicial: MapaPrueba) {
  const llamadasPatch: unknown[] = [];
  const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
    if (!init?.method) {
      return {
        ok: true,
        json: async () => [{ key: "zavia_access_ips", value: mapaInicial }],
      } as Response;
    }
    if (init.method === "PATCH") {
      llamadasPatch.push(JSON.parse(init.body as string));
      return { ok: true, json: async () => ({}) } as Response;
    }
    throw new Error(`Método inesperado en el fetch mockeado: ${init.method}`);
  });
  global.fetch = fetchMock as unknown as typeof fetch;
  return { fetchMock, llamadasPatch };
}

beforeEach(() => {
  process.env.GLOBAL_CONFIG = "https://global-config.vercel.com/ecfg_test?token=test";
  process.env.VERCEL_API_TOKEN = "test-token";
});

afterEach(() => {
  global.fetch = FETCH_ORIGINAL;
  vi.restoreAllMocks();
});

describe("autorizarIp", () => {
  it("nunca sobrescribe una IP protegida (regresión: la oficina no puede perder su autorización permanente)", async () => {
    const mapaInicial: MapaPrueba = {
      [IP_OFICINA]: { expiraEn: null, protegida: true, etiqueta: "Oficina" },
    };
    const { llamadasPatch } = mockearFetch(mapaInicial);

    const resultado = await autorizarIp(IP_OFICINA, { expiraEn: new Date(Date.now() + 4 * 3_600_000).toISOString() });

    expect(resultado).toEqual({ escrita: false, yaPermanente: true });
    // No debe haberse llamado a PATCH en absoluto: cero escritura ante una IP protegida.
    expect(llamadasPatch).toHaveLength(0);
  });

  it("sí autoriza una IP nueva, sin tocar otras entradas existentes", async () => {
    const mapaInicial: MapaPrueba = {
      [IP_OFICINA]: { expiraEn: null, protegida: true, etiqueta: "Oficina" },
    };
    const { llamadasPatch } = mockearFetch(mapaInicial);
    const expiraEn = new Date(Date.now() + 4 * 3_600_000).toISOString();

    const resultado = await autorizarIp(IP_REMOTA, { expiraEn });

    expect(resultado).toEqual({ escrita: true, yaPermanente: false });
    expect(llamadasPatch).toHaveLength(1);
    const mapaEscrito = (llamadasPatch[0] as { items: Array<{ value: MapaPrueba }> }).items[0].value;
    expect(mapaEscrito[IP_REMOTA]).toEqual({ expiraEn });
    expect(mapaEscrito[IP_OFICINA]).toEqual(mapaInicial[IP_OFICINA]);
  });
});

describe("revocarIp", () => {
  it("nunca revoca una IP protegida", async () => {
    const mapaInicial: MapaPrueba = {
      [IP_OFICINA]: { expiraEn: null, protegida: true, etiqueta: "Oficina" },
    };
    const { llamadasPatch } = mockearFetch(mapaInicial);

    const revocada = await revocarIp(IP_OFICINA);

    expect(revocada).toBe(false);
    expect(llamadasPatch).toHaveLength(0);
  });

  it("sí revoca una IP temporal normal", async () => {
    const mapaInicial: MapaPrueba = { [IP_REMOTA]: { expiraEn: new Date().toISOString() } };
    const { llamadasPatch } = mockearFetch(mapaInicial);

    const revocada = await revocarIp(IP_REMOTA);

    expect(revocada).toBe(true);
    const mapaEscrito = (llamadasPatch[0] as { items: Array<{ value: MapaPrueba }> }).items[0].value;
    expect(mapaEscrito[IP_REMOTA]).toBeUndefined();
  });
});

describe("ipEstaVigente", () => {
  it("una IP protegida (expiraEn null) siempre está vigente", () => {
    expect(ipEstaVigente({ expiraEn: null, protegida: true })).toBe(true);
  });

  it("una IP con expiraEn en el futuro está vigente", () => {
    expect(ipEstaVigente({ expiraEn: new Date(Date.now() + 1000).toISOString() })).toBe(true);
  });

  it("una IP con expiraEn en el pasado NO está vigente", () => {
    expect(ipEstaVigente({ expiraEn: new Date(Date.now() - 1000).toISOString() })).toBe(false);
  });

  it("una entrada inexistente (undefined) NO está vigente", () => {
    expect(ipEstaVigente(undefined)).toBe(false);
  });
});
