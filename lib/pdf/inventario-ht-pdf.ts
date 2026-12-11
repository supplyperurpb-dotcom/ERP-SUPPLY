import { readFile } from "fs/promises";
import path from "path";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { formatCantidad, formatDate } from "@/lib/utils";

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

const AZUL = rgb(0.11, 0.29, 0.63);
const GRIS = rgb(0.4, 0.4, 0.4);
const GRIS_LINEA = rgb(0.6, 0.6, 0.6);
const NEGRO = rgb(0.1, 0.1, 0.1);
const BLANCO = rgb(1, 1, 1);

const ANCHO_PAGINA = 841.89; // A4 apaisado (más columnas que un acta normal)
const ALTO_PAGINA = 595.28;
const MARGEN_X = 36;
const MARGEN_INFERIOR = 50;
const ALTO_FILA_MIN = 16;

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
  const logoAltura = 28;
  const logoAncho = (logo.width / logo.height) * logoAltura;

  const anchoTabla = ANCHO_PAGINA - MARGEN_X * 2;
  const anchosColumnas = [60, 230, 90, 55, 55, 35, 65, 65];
  const anchoObservaciones = anchoTabla - anchosColumnas.reduce((acc, a) => acc + a, 0);
  const titulosColumnas = ["Código", "Descripción", "Lote", "F. Prod", "F. Venc", "U.M", "Stock Sist", "Stock FIS", "Observaciones"];
  const anchos = [...anchosColumnas, anchoObservaciones];

  let xAcumulado = MARGEN_X;
  const columnasConX = titulosColumnas.map((titulo, i) => {
    const col = { titulo, ancho: anchos[i], x: xAcumulado };
    xAcumulado += anchos[i];
    return col;
  });

  let page = pdfDoc.addPage([ANCHO_PAGINA, ALTO_PAGINA]);
  let y = ALTO_PAGINA - 40;

  function dibujarLineasVerticales(yTope: number, yFondo: number) {
    for (const col of columnasConX) {
      page.drawLine({ start: { x: col.x, y: yTope }, end: { x: col.x, y: yFondo }, thickness: 0.5, color: GRIS_LINEA });
    }
    page.drawLine({
      start: { x: MARGEN_X + anchoTabla, y: yTope },
      end: { x: MARGEN_X + anchoTabla, y: yFondo },
      thickness: 0.5,
      color: GRIS_LINEA,
    });
  }

  function dibujarEncabezadoTabla() {
    const yTope = y + 14;
    page.drawRectangle({ x: MARGEN_X, y: y - 4, width: anchoTabla, height: 18, color: AZUL });
    for (const col of columnasConX) {
      page.drawText(col.titulo, { x: col.x + 4, y, size: 8, font: bold, color: BLANCO });
    }
    y -= 4;
    dibujarLineasVerticales(yTope, y);
    page.drawLine({ start: { x: MARGEN_X, y }, end: { x: MARGEN_X + anchoTabla, y }, thickness: 0.5, color: GRIS_LINEA });
    y -= 16;
  }

  function nuevaPagina() {
    page = pdfDoc.addPage([ANCHO_PAGINA, ALTO_PAGINA]);
    y = ALTO_PAGINA - 40;
    dibujarEncabezadoTabla();
  }

  page.drawImage(logo, { x: MARGEN_X, y: y - logoAltura + 10, width: logoAncho, height: logoAltura });

  const tituloSize = 14;
  const titulo = "INVENTARIO MENSUAL";
  const anchoTitulo = bold.widthOfTextAtSize(titulo, tituloSize);
  page.drawText(titulo, {
    x: MARGEN_X + (anchoTabla - anchoTitulo) / 2,
    y,
    size: tituloSize,
    font: bold,
    color: NEGRO,
  });

  const textoFecha = `Fecha: ${formatDate(fecha, { timeZone: "America/Lima" })}`;
  const anchoFecha = bold.widthOfTextAtSize(textoFecha, 10);
  page.drawText(textoFecha, { x: MARGEN_X + anchoTabla - anchoFecha, y: y + 2, size: 10, font: bold, color: NEGRO });

  y -= 22;
  page.drawText(`Almacén: ${sanitizarTextoPdf(almacenNombre, regular)}`, { x: MARGEN_X, y, size: 9, font: regular, color: GRIS });
  y -= 18;

  dibujarEncabezadoTabla();

  const colDescripcion = columnasConX[1];
  const colLote = columnasConX[2];
  const colFProd = columnasConX[3];
  const colFVenc = columnasConX[4];
  const colUm = columnasConX[5];
  const colStockSist = columnasConX[6];

  for (const linea of lineas) {
    const codigo = sanitizarTextoPdf(linea.codigo, regular);
    const descripcion = sanitizarTextoPdf(linea.descripcion, regular);
    const lote = linea.lote ? sanitizarTextoPdf(linea.lote, regular) : null;
    const unidadMedida = sanitizarTextoPdf(linea.unidadMedida, regular);

    const lineasDescripcion = envolverTexto(descripcion, regular, 8, colDescripcion.ancho - 8);
    const alturaFila = Math.max(ALTO_FILA_MIN, 10 * lineasDescripcion.length + 6);
    if (y - alturaFila < MARGEN_INFERIOR) nuevaPagina();

    const yTopeFila = y + 10;
    const yTextoInicial = y;

    page.drawText(codigo, { x: columnasConX[0].x + 4, y: yTextoInicial, size: 8, font: regular, color: NEGRO });
    for (let i = 0; i < lineasDescripcion.length; i++) {
      page.drawText(lineasDescripcion[i], {
        x: colDescripcion.x + 4,
        y: yTextoInicial - i * 10,
        size: 8,
        font: regular,
        color: NEGRO,
      });
    }
    page.drawText(lote ?? "—", { x: colLote.x + 4, y: yTextoInicial, size: 8, font: regular, color: NEGRO });
    page.drawText(linea.fechaProduccion ? formatDate(linea.fechaProduccion) : "—", {
      x: colFProd.x + 4,
      y: yTextoInicial,
      size: 7.5,
      font: regular,
      color: NEGRO,
    });
    page.drawText(linea.fechaVencimiento ? formatDate(linea.fechaVencimiento) : "—", {
      x: colFVenc.x + 4,
      y: yTextoInicial,
      size: 7.5,
      font: regular,
      color: NEGRO,
    });
    page.drawText(unidadMedida, { x: colUm.x + 4, y: yTextoInicial, size: 8, font: regular, color: NEGRO });
    page.drawText(formatCantidad(linea.stockSistema), {
      x: colStockSist.x + 4,
      y: yTextoInicial,
      size: 8,
      font: bold,
      color: NEGRO,
    });
    // "Stock FIS" y "Observaciones" quedan en blanco: se llenan a mano en el conteo físico.

    y -= alturaFila;
    dibujarLineasVerticales(yTopeFila, y);
    page.drawLine({ start: { x: MARGEN_X, y }, end: { x: MARGEN_X + anchoTabla, y }, thickness: 0.5, color: GRIS_LINEA });
  }

  return pdfDoc.save();
}
