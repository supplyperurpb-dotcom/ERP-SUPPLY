import { NextResponse } from "next/server";
import { getUsuarioActual } from "@/lib/auth/session";
import { obtenerDatosReporteRecepcion, obtenerStockCamara, resolverFechaCosechaFiltro } from "@/lib/acopio-reporte";
import { generarReporteRecepcionPdf } from "@/lib/pdf/reporte-recepcion-pdf";

const TIPOS_OPERACION = ["Exportable", "Descarte Campo"] as const;

// Misma fuente de datos y mismos filtros que el dashboard
// (app/(dashboard)/acopio/reporte/page.tsx) — el botón "Generar Tarja PDF"
// abre esta ruta con la query string de los filtros actualmente aplicados
// en pantalla, así que ambas vistas siempre muestran los mismos números.
export async function GET(request: Request) {
  // Esta ruta está excluida del matcher del middleware (ver middleware.ts:
  // "api/pdf" queda afuera, para no bloquear la descarga directa) —
  // auditoría de seguridad, 2026-12-21: exige sesión por sí misma.
  const usuario = await getUsuarioActual();
  if (!usuario) {
    return NextResponse.json({ error: "Debes iniciar sesión para acceder a este documento." }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const desde = searchParams.get("desde") ?? undefined;
  const hasta = searchParams.get("hasta") ?? undefined;
  const semana = searchParams.get("semana") ?? undefined;
  const tipoParam = searchParams.get("tipo") ?? undefined;
  const campania = searchParams.get("campania") ?? undefined;
  const modulo = searchParams.get("modulo") ?? undefined;
  const variedad = searchParams.get("variedad") ?? undefined;
  const estadoDespacho = searchParams.get("estadoDespacho") === "DESPACHADO" ? "DESPACHADO" : "EN_CAMARA";

  const tipoOperacion = TIPOS_OPERACION.includes(tipoParam as (typeof TIPOS_OPERACION)[number])
    ? (tipoParam as (typeof TIPOS_OPERACION)[number])
    : null;

  const fechaCosecha = resolverFechaCosechaFiltro({ desde, hasta, semana, campania });
  const [datos, stockCamara] = await Promise.all([
    obtenerDatosReporteRecepcion({
      fechaCosecha,
      tipoOperacion,
      modulo: modulo ?? null,
      variedad: variedad ?? null,
    }),
    obtenerStockCamara(fechaCosecha, estadoDespacho),
  ]);

  const rangoFechasTexto = desde || hasta ? `${desde ?? "…"} – ${hasta ?? "…"}` : "Todas";
  const anioCampania = Number(campania);
  const campaniaTexto = campania && Number.isFinite(anioCampania) ? String(anioCampania) : "Todas";
  const generadoEn = new Date().toLocaleString("es-PE", {
    timeZone: "America/Lima",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const bytes = await generarReporteRecepcionPdf({
    generadoEn,
    rangoFechasTexto,
    campaniaTexto,
    moduloTexto: modulo ?? "Todos",
    variedadTexto: variedad ?? "Todas",
    cantidadIngresos: datos.cantidadIngresos,
    kgRecepcionado: datos.kgRecepcionado,
    kgAprovechable: datos.kgAprovechable,
    pctAprovechable: datos.pctAprovechable,
    kgNacionalCampo: datos.kgNacionalCampo,
    pctNacionalCampo: datos.pctNacionalCampo,
    resumen: datos.resumen,
    tituloStockCamara: estadoDespacho === "DESPACHADO" ? "Despachado" : "Stock en Cámara",
    stockCamara: stockCamara.map((f) => ({
      numeroTarja: f.numeroTarja,
      numeroPallet: f.numeroPallet,
      variedad: f.variedad,
      etiqueta: f.etiqueta,
      bandejas: f.bandejas,
      pesoNetoKg: f.pesoNetoKg,
    })),
  });

  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'inline; filename="tarja-recepcion.pdf"',
    },
  });
}
