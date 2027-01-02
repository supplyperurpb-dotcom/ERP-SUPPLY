import { NextResponse } from "next/server";
import { validarTokenAcceso } from "@/lib/zavia-access/auth-token";
import { leerIpsAutorizadas, ipEstaVigente } from "@/lib/zavia-access/edge-config";

// ZAVIA ACCESS — ver DISENO_SISTEMA_ZAVIA_ACCESS.md (no versionado). Lista
// completa de IPs autorizadas (vigentes o no) para la pantalla principal y
// la tabla de "direcciones autorizadas" de la app Windows, más si la IP de
// origen de ESTA request ya está autorizada — así la UI puede mostrar su
// propio estado sin que el cliente tenga que confiar en lo que detectó él
// mismo como su IP pública.
export async function GET(request: Request) {
  const tokenValido = await validarTokenAcceso(request);
  if (!tokenValido) {
    return NextResponse.json({ error: "Token inválido, revocado o sin permiso de administrador." }, { status: 401 });
  }

  const forwardedFor = request.headers.get("x-forwarded-for");
  const ipOrigen = forwardedFor?.split(",")[0]?.trim() ?? request.headers.get("x-real-ip") ?? null;

  const mapa = await leerIpsAutorizadas();
  const ahora = new Date();

  const direcciones = Object.entries(mapa).map(([ip, entrada]) => ({
    ip,
    etiqueta: entrada.etiqueta ?? null,
    protegida: entrada.protegida ?? false,
    expiraEn: entrada.expiraEn,
    vigente: ipEstaVigente(entrada, ahora),
  }));

  return NextResponse.json({
    ipOrigen,
    ipOrigenAutorizada: ipOrigen !== null && ipEstaVigente(mapa[ipOrigen], ahora),
    direcciones,
  });
}
