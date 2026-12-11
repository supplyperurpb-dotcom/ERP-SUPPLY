import { readFile } from "fs/promises";
import path from "path";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { formatDate } from "@/lib/utils";

// Parte un texto en líneas que caben en `anchoMax` (misma lógica que
// traslado-almacen-pdf.ts).
function envolverTexto(texto: string, font: PDFFont, size: number, anchoMax: number, maxLineas = 3): string[] {
  const palabras = texto.split(/\s+/).filter(Boolean);
  const lineas: string[] = [];
  let actual = "";
  for (const palabra of palabras) {
    const candidata = actual ? `${actual} ${palabra}` : palabra;
    if (font.widthOfTextAtSize(candidata, size) <= anchoMax) {
      actual = candidata;
    } else {
      if (actual) lineas.push(actual);
      actual = palabra;
    }
  }
  if (actual) lineas.push(actual);
  if (lineas.length > maxLineas) {
    const resto = lineas.slice(0, maxLineas);
    let ultima = resto[maxLineas - 1];
    while (font.widthOfTextAtSize(`${ultima}…`, size) > anchoMax && ultima.length > 1) {
      ultima = ultima.slice(0, -1);
    }
    resto[maxLineas - 1] = `${ultima}…`;
    return resto;
  }
  return lineas.length > 0 ? lineas : [""];
}

// Equivalentes WinAnsi de caracteres que aparecen en descripciones de SKU
// (ej. "µS/cm" tipeado con la Mu griega en vez del signo micro) pero que la
// fuente estándar de pdf-lib no puede codificar y hacen fallar el PDF entero.
const MAPEO_CARACTERES_PDF: Record<string, string> = {
  Μ: "µ", // Mu griega mayúscula
  μ: "µ", // mu griega minúscula
};

// Reemplaza cualquier carácter no codificable en WinAnsi (no solo los del
// mapeo de arriba) para que un dato inesperado nunca tumbe la generación
// del PDF completo — se usa "?" como último recurso.
function sanitizarTextoPdf(texto: string, font: PDFFont): string {
  try {
    font.widthOfTextAtSize(texto, 10);
    return texto;
  } catch {
    let resultado = "";
    for (const caracter of texto) {
      try {
        font.widthOfTextAtSize(caracter, 10);
        resultado += caracter;
      } catch {
        resultado += MAPEO_CARACTERES_PDF[caracter] ?? "?";
      }
    }
    return resultado;
  }
}

// Formato numérico con coma decimal (pedido explícito, 2026-12-11): "100,00"
// en vez del "100.00"/"100" que usa formatCantidad en el resto de la app —
// este es un formato de impresión específico de la Hoja de Toma, no el
// criterio general del ERP.
function formatNumeroHt(n: number): string {
  return n.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const AZUL = rgb(0.11, 0.29, 0.63);
const GRIS = rgb(0.4, 0.4, 0.4);
const GRIS_LINEA = rgb(0.6, 0.6, 0.6);
const NEGRO = rgb(0.1, 0.1, 0.1);
const BLANCO = rgb(1, 1, 1);

const ANCHO_PAGINA = 841.89; // A4 apaisado (más columnas que un acta normal)
const ALTO_PAGINA = 595.28;
const MARGEN_X = 36;
const MARGEN_INFERIOR = 56;
const ALTO_FILA_MIN = 16;
const ALTO_ENCABEZADO_TABLA = 18;
const INTERLINEA_DESCRIPCION = 10;

// Columnas cuyo encabezado y dato van centrados horizontalmente (pedido
// explícito, 2026-12-11); Código/Descripción quedan a la izquierda y
// Stock Sist a la derecha por ser un número (pedido aparte).
const COLUMNAS_CENTRADAS = new Set(["Lote", "F. Prod", "F. Venc", "U.M"]);

export type LineaInventarioHtPdf = {
  codigo: string;
  descripcion: string;
  lote: string | null;
  fechaProduccion: Date | null;
  fechaVencimiento: Date | null;
  unidadMedida: string;
  stockSistema: number;
};

// Hoja de Toma (HT) para el conteo físico mensual de inventario: una fila
// por cada registro de stock del almacén (igual criterio de separación por
// lote/sin-lote que calcularReporteStock), con "Stock FIS" y
// "Observaciones" en blanco para llenar a mano durante el conteo.
export async function generarInventarioHtPdf({
  almacenNombre,
  fecha,
  lineas,
}: {
  almacenNombre: string;
  fecha: Date;
  lineas: LineaInventarioHtPdf[];
}): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const regular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const logoBytes = await readFile(path.join(process.cwd(), "public", "logo-rpb.jpg"));
  const logo = await pdfDoc.embedJpg(logoBytes);
  const logoAltura = 26;
  const logoAncho = (logo.width / logo.height) * logoAltura;

  const anchoTabla = ANCHO_PAGINA - MARGEN_X * 2;
  const anchosColumnas = [60, 230, 90, 55, 55, 35, 65, 65];
  const anchoObservaciones = anchoTabla - anchosColumnas.reduce((acc, a) => acc + a, 0);
  const titulosColumnas = ["Código", "Descripción", "Lote", "F. Prod", "F. Venc", "U.M", "Stock Sist", "Stock FIS", "Observaciones"];
  const anchos = [...anchosColumnas, anchoObservaciones];

  let xAcumulado = MARGEN_X;
  const columnas = titulosColumnas.map((titulo, i) => {
    const col = { titulo, ancho: anchos[i], x: xAcumulado, centrada: COLUMNAS_CENTRADAS.has(titulo) };
    xAcumulado += anchos[i];
    return col;
  });
  const [colCodigo, colDescripcion, colLote, colFProd, colFVenc, colUm, colStockSist] = columnas;

  const almacenNombreSano = sanitizarTextoPdf(almacenNombre, regular);
  const textoFecha = `Fecha: ${formatDate(fecha, { timeZone: "America/Lima" })}`;

  let page!: PDFPage;
  let y = 0;

  // Dibuja el texto centrado horizontalmente dentro de una columna.
  function textoCentrado(texto: string, col: (typeof columnas)[number], yBase: number, size: number, font: PDFFont, color: ReturnType<typeof rgb>) {
    const ancho = font.widthOfTextAtSize(texto, size);
    page.drawText(texto, { x: col.x + (col.ancho - ancho) / 2, y: yBase, size, font, color });
  }

  function dibujarLineasVerticales(yTope: number, yFondo: number) {
    for (const col of columnas) {
      page.drawLine({ start: { x: col.x, y: yTope }, end: { x: col.x, y: yFondo }, thickness: 0.5, color: GRIS_LINEA });
    }
    page.drawLine({
      start: { x: MARGEN_X + anchoTabla, y: yTope },
      end: { x: MARGEN_X + anchoTabla, y: yFondo },
      thickness: 0.5,
      color: GRIS_LINEA,
    });
  }

  // Encabezado completo (logo, título, fecha, almacén) + encabezado de
  // columnas de la tabla: se repite igual en todas las páginas (pedido
  // explícito, 2026-12-11). Devuelve el y donde empieza la primera fila.
  function dibujarEncabezadoPagina(): number {
    let yActual = ALTO_PAGINA - 40;

    page.drawImage(logo, { x: MARGEN_X, y: yActual - logoAltura, width: logoAncho, height: logoAltura });

    const tituloSize = 14;
    const titulo = "INVENTARIO MENSUAL";
    const anchoTitulo = bold.widthOfTextAtSize(titulo, tituloSize);
    page.drawText(titulo, { x: MARGEN_X + (anchoTabla - anchoTitulo) / 2, y: yActual, size: tituloSize, font: bold, color: NEGRO });

    const anchoFecha = bold.widthOfTextAtSize(textoFecha, 10);
    page.drawText(textoFecha, { x: MARGEN_X + anchoTabla - anchoFecha, y: yActual + 2, size: 10, font: bold, color: NEGRO });

    // Más espacio que el logo (antes quedaba pegado al texto de abajo).
    yActual -= logoAltura + 14;
    page.drawText(`Almacén: ${almacenNombreSano}`, { x: MARGEN_X, y: yActual, size: 9, font: regular, color: NEGRO });
    yActual -= 18;

    const yTopeEncabezado = yActual;
    const yFondoEncabezado = yActual - ALTO_ENCABEZADO_TABLA;
    page.drawRectangle({ x: MARGEN_X, y: yFondoEncabezado, width: anchoTabla, height: ALTO_ENCABEZADO_TABLA, color: AZUL });
    const yTextoEncabezado = yFondoEncabezado + ALTO_ENCABEZADO_TABLA / 2 - 3;
    for (const col of columnas) {
      if (col.centrada) {
        textoCentrado(col.titulo, col, yTextoEncabezado, 8, bold, BLANCO);
      } else if (col.titulo === "Stock Sist") {
        const anchoTitulo = bold.widthOfTextAtSize(col.titulo, 8);
        page.drawText(col.titulo, { x: col.x + col.ancho - anchoTitulo - 6, y: yTextoEncabezado, size: 8, font: bold, color: BLANCO });
      } else {
        page.drawText(col.titulo, { x: col.x + 4, y: yTextoEncabezado, size: 8, font: bold, color: BLANCO });
      }
    }
    dibujarLineasVerticales(yTopeEncabezado, yFondoEncabezado);
    page.drawLine({ start: { x: MARGEN_X, y: yTopeEncabezado }, end: { x: MARGEN_X + anchoTabla, y: yTopeEncabezado }, thickness: 0.5, color: GRIS_LINEA });
    page.drawLine({ start: { x: MARGEN_X, y: yFondoEncabezado }, end: { x: MARGEN_X + anchoTabla, y: yFondoEncabezado }, thickness: 0.5, color: GRIS_LINEA });

    return yFondoEncabezado;
  }

  function nuevaPagina() {
    page = pdfDoc.addPage([ANCHO_PAGINA, ALTO_PAGINA]);
    y = dibujarEncabezadoPagina();
  }

  nuevaPagina();

  for (const linea of lineas) {
    const codigo = sanitizarTextoPdf(linea.codigo, regular);
    const descripcion = sanitizarTextoPdf(linea.descripcion, regular);
    const lote = linea.lote ? sanitizarTextoPdf(linea.lote, regular) : null;
    const unidadMedida = sanitizarTextoPdf(linea.unidadMedida, regular);
    const textoFProd = linea.fechaProduccion ? formatDate(linea.fechaProduccion) : "—";
    const textoFVenc = linea.fechaVencimiento ? formatDate(linea.fechaVencimiento) : "—";
    const textoStock = formatNumeroHt(linea.stockSistema);

    const lineasDescripcion = envolverTexto(descripcion, regular, 8, colDescripcion.ancho - 8);
    const alturaFila = Math.max(ALTO_FILA_MIN, lineasDescripcion.length * INTERLINEA_DESCRIPCION + 6);

    if (y - alturaFila < MARGEN_INFERIOR) nuevaPagina();

    const yTopeFila = y;
    const yFondoFila = y - alturaFila;
    const yCentro = (yTopeFila + yFondoFila) / 2;
    const baseCentrada = (size: number) => yCentro - size * 0.32;

    page.drawText(codigo, { x: colCodigo.x + 4, y: baseCentrada(8), size: 8, font: regular, color: NEGRO });

    const n = lineasDescripcion.length;
    for (let i = 0; i < n; i++) {
      const yLinea = yCentro + ((n - 1) / 2 - i) * INTERLINEA_DESCRIPCION - 8 * 0.32;
      page.drawText(lineasDescripcion[i], { x: colDescripcion.x + 4, y: yLinea, size: 8, font: regular, color: NEGRO });
    }

    textoCentrado(lote ?? "—", colLote, baseCentrada(8), 8, regular, NEGRO);
    textoCentrado(textoFProd, colFProd, baseCentrada(7.5), 7.5, regular, NEGRO);
    textoCentrado(textoFVenc, colFVenc, baseCentrada(7.5), 7.5, regular, NEGRO);
    textoCentrado(unidadMedida, colUm, baseCentrada(8), 8, regular, NEGRO);
    const anchoStock = bold.widthOfTextAtSize(textoStock, 8);
    page.drawText(textoStock, { x: colStockSist.x + colStockSist.ancho - anchoStock - 6, y: baseCentrada(8), size: 8, font: bold, color: NEGRO });
    // "Stock FIS" y "Observaciones" quedan en blanco: se llenan a mano en el conteo físico.

    dibujarLineasVerticales(yTopeFila, yFondoFila);
    page.drawLine({ start: { x: MARGEN_X, y: yFondoFila }, end: { x: MARGEN_X + anchoTabla, y: yFondoFila }, thickness: 0.5, color: GRIS_LINEA });

    y = yFondoFila;
  }

  const paginas = pdfDoc.getPages();
  paginas.forEach((pg, i) => {
    const texto = `Página ${i + 1} de ${paginas.length}`;
    const ancho = regular.widthOfTextAtSize(texto, 8);
    pg.drawText(texto, { x: ANCHO_PAGINA - MARGEN_X - ancho, y: 24, size: 8, font: regular, color: GRIS });
  });

  return pdfDoc.save();
}
