import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

// Evita que el middleware llame a la red real (Supabase) en las rutas que sí
// llegan a esa parte — las pruebas de /api/pdf y /api/zavia-access nunca
// deberían necesitarlo (ver abajo), pero se mockea igual para poder probar
// también el camino normal de una ruta de dashboard sin sesión.
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: { getUser: async () => ({ data: { user: null } }) },
  }),
}));

const { evaluarAccesoPorIpMock } = vi.hoisted(() => ({ evaluarAccesoPorIpMock: vi.fn() }));
vi.mock("@/lib/zavia-access/ip-gate", () => ({ evaluarAccesoPorIp: evaluarAccesoPorIpMock }));

afterEach(() => {
  evaluarAccesoPorIpMock.mockReset();
});

function construirRequest(pathname: string) {
  return new NextRequest(new URL(pathname, "https://erp-supply-azure.vercel.app"));
}

describe("middleware — control de IP sobre /api/pdf (regresión: antes quedaba totalmente afuera)", () => {
  it("bloquea /api/pdf/orden-compra/[id] cuando la IP no está autorizada", async () => {
    evaluarAccesoPorIpMock.mockResolvedValue({ bloquear: true, ip: "9.9.9.9" });
    const { middleware } = await import("./middleware");

    const respuesta = await middleware(construirRequest("/api/pdf/orden-compra/abc123"));

    expect(respuesta.status).toBe(403);
    expect(evaluarAccesoPorIpMock).toHaveBeenCalledOnce();
  });

  it("deja pasar /api/pdf/orden-compra/[id] cuando la IP sí está autorizada, sin redirigir a /login", async () => {
    evaluarAccesoPorIpMock.mockResolvedValue({ bloquear: false });
    const { middleware } = await import("./middleware");

    const respuesta = await middleware(construirRequest("/api/pdf/orden-compra/abc123"));

    expect(respuesta.status).not.toBe(403);
    expect(respuesta.headers.get("location")).toBeNull();
  });
});

describe("middleware — /api/zavia-access sigue exenta del control de IP", () => {
  it("nunca llama a evaluarAccesoPorIp para estas rutas", async () => {
    const { middleware } = await import("./middleware");

    const respuesta = await middleware(construirRequest("/api/zavia-access/estado"));

    expect(evaluarAccesoPorIpMock).not.toHaveBeenCalled();
    expect(respuesta.headers.get("location")).toBeNull();
  });
});

describe("middleware — rutas normales del dashboard sin cambios de comportamiento", () => {
  it("redirige a /login cuando no hay sesión, igual que antes", async () => {
    evaluarAccesoPorIpMock.mockResolvedValue({ bloquear: false });
    const { middleware } = await import("./middleware");

    const respuesta = await middleware(construirRequest("/logistica/sku"));

    expect(respuesta.status).toBe(307);
    expect(respuesta.headers.get("location")).toContain("/login");
  });
});
