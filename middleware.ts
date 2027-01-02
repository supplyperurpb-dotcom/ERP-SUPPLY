import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { evaluarAccesoPorIp } from "@/lib/zavia-access/ip-gate";

// "/stock-usuarios" (pedido explícito, 2026-12-04): vista de solo lectura
// pensada para compartir sin que el destinatario necesite una cuenta —
// ver app/stock-usuarios/page.tsx. A diferencia de "/login", sigue
// mostrándose igual aunque quien entre SÍ tenga sesión (ver más abajo):
// no tiene sentido rebotar a un usuario logueado que abrió el enlace.
const RUTAS_PUBLICAS = ["/login", "/stock-usuarios"];
const RUTAS_SOLO_SIN_SESION = ["/login"];

// ZAVIA ACCESS (ver DISENO_SISTEMA_ZAVIA_ACCESS.md, no versionado) — estas
// rutas quedan FUERA del control por IP a propósito: son las que permiten
// autorizar una IP nueva, así que si quedaran adentro nadie podría volver a
// entrar una vez bloqueado. Su propia seguridad es el token de acceso
// personal (ver lib/zavia-access/auth-token.ts), no la IP de origen.
const RUTAS_EXENTAS_DE_CONTROL_IP = ["/api/zavia-access"];

// Estas rutas SÍ deben pasar por el control de IP, pero manejan su propia
// verificación de sesión adentro del route handler (ver
// app/api/pdf/orden-compra/[id]/route.ts, decisión 2026-12-18: antes
// estaban totalmente afuera del matcher del middleware) — si las dejáramos
// caer en el bloque de sesión de abajo, un request sin cookie terminaría
// redirigido a /login en vez de recibir el 401 JSON propio de la ruta.
const RUTAS_EXENTAS_DE_REDIRECCION_SESION = ["/api/pdf"];

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const esRutaExentaDeControlIp = RUTAS_EXENTAS_DE_CONTROL_IP.some((ruta) => pathname.startsWith(ruta));

  if (!esRutaExentaDeControlIp) {
    const gate = await evaluarAccesoPorIp(request);
    if (gate.bloquear) {
      return new NextResponse("Acceso no autorizado desde esta dirección IP.", { status: 403 });
    }
  } else {
    // Estas rutas se autentican con su propio token (ver
    // lib/zavia-access/auth-token.ts), no con la sesión de Supabase de la
    // app normal — si siguieran de largo, el bloque de abajo las rebotaría
    // a /login por no traer cookie de sesión.
    return NextResponse.next();
  }

  if (RUTAS_EXENTAS_DE_REDIRECCION_SESION.some((ruta) => pathname.startsWith(ruta))) {
    return NextResponse.next();
  }

  // Reenvía la ruta actual como header — es la forma de que un Server
  // Component (el layout del dashboard) sepa qué ruta se está pidiendo,
  // para el control de acceso real por módulo/submódulo (ver rutaPermitida
  // en lib/auth/acceso-modulos.ts).
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-pathname", request.nextUrl.pathname);

  let response = NextResponse.next({ request: { headers: requestHeaders } });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return request.cookies.get(name)?.value;
        },
        set(name: string, value: string, options: Record<string, unknown>) {
          response = NextResponse.next({ request: { headers: requestHeaders } });
          response.cookies.set(name, value, options);
        },
        remove(name: string, options: Record<string, unknown>) {
          response = NextResponse.next({ request: { headers: requestHeaders } });
          response.cookies.set(name, "", options);
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const esRutaPublica = RUTAS_PUBLICAS.some((ruta) => request.nextUrl.pathname.startsWith(ruta));

  if (!user && !esRutaPublica) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("redirectTo", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }

  const esRutaSoloSinSesion = RUTAS_SOLO_SIN_SESION.some((ruta) => request.nextUrl.pathname.startsWith(ruta));
  if (user && esRutaSoloSinSesion) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.json|sw.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
