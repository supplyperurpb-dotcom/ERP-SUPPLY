import type { NextRequest } from "next/server";
import { leerIpsAutorizadas, ipEstaVigente } from "@/lib/zavia-access/edge-config";

// ZAVIA ACCESS — ver DISENO_SISTEMA_ZAVIA_ACCESS.md (no versionado).
//
// Next.js 15 en Vercel ya no expone `request.ip` (quitado de NextRequest) —
// Vercel recomienda leer la IP real del cliente desde el header
// "x-forwarded-for" que su proxy agrega en el borde (ver
// vercel.com/docs/headers/request-headers#x-forwarded-for). Puede traer
// varias IPs separadas por coma si hay más de un proxy encadenado; la
// primera es la del cliente real.
export function obtenerIpCliente(request: NextRequest): string | null {
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const primera = forwardedFor.split(",")[0]?.trim();
    if (primera) return primera;
  }
  const real = request.headers.get("x-real-ip");
  return real ?? null;
}

// Modo seguro por defecto (pedido explícito del diseño, §8 Fase 2): mientras
// esta variable no sea exactamente "true", el gate NUNCA bloquea un
// request — solo registra en el log de servidor lo que HABRÍA bloqueado,
// para poder confirmar que la detección de IP y el Global Config funcionan
// antes de arriesgar un corte real de acceso a producción.
function enforzando(): boolean {
  return process.env.ZAVIA_ACCESS_ENFORCE === "true";
}

export type ResultadoGateIp =
  | { bloquear: false }
  | { bloquear: true; ip: string | null };

export async function evaluarAccesoPorIp(request: NextRequest): Promise<ResultadoGateIp> {
  // Sin Global Config conectado todavía, el gate queda inerte — no hay
  // forma de autorizar nada, así que bloquear sería dejar a todo el mundo
  // afuera sin ninguna vía de recuperación.
  if (!process.env.EDGE_CONFIG && !process.env.GLOBAL_CONFIG) {
    return { bloquear: false };
  }

  const ip = obtenerIpCliente(request);
  const mapa = await leerIpsAutorizadas();
  const autorizada = ip !== null && ipEstaVigente(mapa[ip]);

  if (autorizada) return { bloquear: false };

  if (!enforzando()) {
    console.warn(`[zavia-access] IP ${ip ?? "(desconocida)"} NO autorizada — modo prueba, no se bloquea todavía.`);
    return { bloquear: false };
  }

  return { bloquear: true, ip };
}
