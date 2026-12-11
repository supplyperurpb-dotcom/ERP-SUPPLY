import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Código corto de quien aprobó un documento (SOLPED u OC/OS), para la
// trazabilidad del PDF en vez de nombre completo + cargo: inicial del
// nombre + apellido(s) pegado, en mayúsculas. Ej. "Carlos" "Gozzer" ->
// "CGOZZER"; "Jorge" "Quijano" -> "JQUIJANO".
export function codigoAprobador(nombres: string, apellidos: string): string {
  const inicial = nombres.trim().charAt(0);
  // Solo el primer apellido (paterno) — `apellidos` puede traer los dos
  // juntos separados por espacio (p. ej. "Camasca Rafael"), y antes se
  // unían ambos sin espacio (bug: "SCAMASCARAFAEL" en vez de "SCAMASCA").
  const primerApellido = apellidos.trim().split(/\s+/)[0] ?? "";
  return `${inicial}${primerApellido}`.toUpperCase();
}

// Nombre completo de un RetiradorAutorizado (apellidoMaterno es opcional,
// ver prisma/schema.prisma) — centralizado acá porque se arma igual en
// varias páginas (tabla, combobox, PDF de consumo).
export function nombreCompletoRetirador(r: { nombres: string; apellidoPaterno: string; apellidoMaterno: string | null }): string {
  return [r.nombres, r.apellidoPaterno, r.apellidoMaterno].filter(Boolean).join(" ");
}

// Nombre abreviado de un RetiradorAutorizado para "Retirado por" en
// Consumo/Devolución de Almacén: el PRIMER nombre completo + el PRIMER
// apellido (nunca el apellido materno) — pedido explícito, 2026-12-10,
// reemplaza la versión anterior a solo iniciales ("E. H."), que en el PDF
// quedaba ilegible. Se usa SOLO al guardar, no en el combobox de búsqueda
// (que sigue mostrando/filtrando por el nombre completo, ver
// nombreCompletoRetirador, para que se pueda ubicar a la persona buscando
// por cualquier parte de su nombre).
export function nombreAbreviadoRetirador(r: { nombres: string; apellidoPaterno: string }): string {
  const primerNombre = r.nombres.trim().split(/\s+/)[0] ?? "";
  const primerApellido = r.apellidoPaterno.trim().split(/\s+/)[0] ?? "";
  return `${primerNombre} ${primerApellido}`.trim();
}

// Mismo criterio que nombreAbreviadoRetirador, pero para un Usuario del
// sistema: nombres/apellidos vienen cada uno como un solo campo que puede
// traer varias palabras (ej. "Juan Carlos" / "Pérez García") — se toma
// solo la primera de cada uno.
export function nombreAbreviadoUsuario(u: { nombres: string; apellidos: string }): string {
  const primerNombre = u.nombres.trim().split(/\s+/)[0] ?? "";
  const primerApellido = u.apellidos.trim().split(/\s+/)[0] ?? "";
  return `${primerNombre} ${primerApellido}`.trim();
}

// Calcula el siguiente número de una serie tipo "IF-0001" a partir del
// MÁXIMO correlativo ya usado (no de `count()` de filas). Usar `count()+1`
// para numerar es frágil: si alguna fila se borra (o el conteo no coincide
// con el correlativo más alto por cualquier otro motivo), el siguiente
// número calculado puede coincidir con uno que ya existe y la creación
// falla por violar la restricción de unicidad. Se le pasan los números ya
// existentes de esa serie (ya filtrados por prefijo) y devuelve el
// siguiente, sin importar huecos en la secuencia.
export function maximoNumero(numerosExistentes: string[], prefijo: string): number {
  let maximo = 0;
  for (const numero of numerosExistentes) {
    // Si dos series comparten la misma longitud de prefijo (p. ej. "SP-" y
    // "SS-"), un número de la otra serie no debe contarse como propio solo
    // porque al recortar coincida en longitud.
    if (!numero.startsWith(prefijo)) continue;
    const valor = parseInt(numero.slice(prefijo.length), 10);
    if (Number.isFinite(valor) && valor > maximo) maximo = valor;
  }
  return maximo;
}

export function siguienteNumero(numerosExistentes: string[], prefijo: string, ancho = 4): string {
  return `${prefijo}${String(maximoNumero(numerosExistentes, prefijo) + 1).padStart(ancho, "0")}`;
}

// Número de tarja a partir del pallet que la originó (pedido explícito,
// 2026-11-18): ya no es un correlativo propio de la tarja, sigue el
// correlativo del pallet (ej. pallet "PAL-1265" -> "RPB MP 26-1265"). Se
// toma todo lo que va después del último "-" del número de pallet.
export function numeroTarjaDesdePallet(numeroPallet: string, prefijoTarja: string): string {
  const correlativo = numeroPallet.slice(numeroPallet.lastIndexOf("-") + 1);
  return `${prefijoTarja}${correlativo}`;
}

// Reparte un monto total (p. ej. el flete de un ingreso/traslado/consumo)
// entre varias líneas según su peso (p. ej. el subtotal de cada línea), de
// forma que la suma de lo repartido sea exactamente igual al total (el
// redondeo de la última línea absorbe la diferencia de centavos). Si todos
// los pesos son 0 (o el total es 0/null), reparte el monto en partes iguales
// para no perder el flete por una división entre cero.
export function prorratear(total: number | null | undefined, pesos: number[]): number[] {
  const montoTotal = total ?? 0;
  if (pesos.length === 0) return [];
  if (montoTotal === 0) return pesos.map(() => 0);

  const sumaPesos = pesos.reduce((a, b) => a + b, 0);
  const partes =
    sumaPesos > 0
      ? pesos.map((peso) => (montoTotal * peso) / sumaPesos)
      : pesos.map(() => montoTotal / pesos.length);

  const partesRedondeadas = partes.map((p) => Math.round(p * 10000) / 10000);
  const diferencia = montoTotal - partesRedondeadas.reduce((a, b) => a + b, 0);
  if (partesRedondeadas.length > 0) {
    partesRedondeadas[partesRedondeadas.length - 1] += Math.round(diferencia * 10000) / 10000;
  }
  return partesRedondeadas;
}

// Los campos `Decimal` de Prisma son instancias de clase (decimal.js), no
// objetos planos, así que React no permite pasarlos como prop de un Server
// Component a un Client Component ("Only plain objects can be passed...").
// Se usa antes de pasar resultados de Prisma con campos Decimal a un Client
// Component (p. ej. las tablas/diálogos de SKU y Catálogo de taras).
export function serializar<T>(data: T): T {
  return JSON.parse(JSON.stringify(data));
}

// Los campos de fecha "de calendario" (fechaCosecha, fechaDespacho, fecha de
// solicitud/orden, fechaEmision, fechaTraslado, ...) se capturan con
// <input type="date"> ("2026-09-11") y se guardan vía z.coerce.date(), que
// los ancla a medianoche UTC de ese día. Por eso se formatean en UTC por
// defecto: formatearlos en la zona horaria local del servidor (Node no usa
// UTC por defecto salvo que el SO/proceso esté configurado así) los movería
// un día para atrás en cualquier huso horario detrás de UTC, incluido Perú.
// Los timestamps reales (createdAt, fechaIngreso, movimiento.fecha, ...) no
// deben usar este default — se les pasa { timeZone: "America/Lima" }.
export function formatDate(date: Date | string, opciones: { timeZone?: string } = {}) {
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("es-PE", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: opciones.timeZone ?? "UTC",
  }).format(d);
}

// A diferencia de formatDate, esto se usa para timestamps reales (momentos,
// no fechas de calendario elegidas en un <input type="date">), así que se
// fija a la zona horaria de la empresa (Perú, UTC-5 todo el año, sin
// horario de verano) en vez de UTC — de lo contrario un ingreso registrado
// de noche (hora Perú) podría mostrar el día siguiente.
export function formatDateTime(date: Date | string, opciones: { timeZone?: string } = {}) {
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("es-PE", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: opciones.timeZone ?? "America/Lima",
  }).format(d);
}

export function formatKg(value: number | string) {
  const n = typeof value === "string" ? Number(value) : value;
  return `${n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 3 })} kg`;
}

// Cantidad simple (no moneda) con comas de miles, p. ej. 20000 -> "20,000".
// Hasta 3 decimales (igual que el Decimal(12,3) típico de cantidad en
// Prisma), sin forzar decimales de más si el número es entero.
export function formatCantidad(value: number | string) {
  const n = typeof value === "string" ? Number(value) : value;
  return n.toLocaleString("es-PE", { maximumFractionDigits: 3 });
}

// Kg a toneladas, para las etiquetas que van encima de las barras en el
// dashboard de Exportaciones (el tooltip, en cambio, sigue mostrando el
// kg real vía formatCantidad). Entero cuando llega a 1 TN o más; con un
// decimal cuando es menos de 1 TN, porque redondear ahí a entero perdería
// casi toda la cifra (ej. 0.8 TN se volvería "1 TN").
export function formatToneladas(kg: number): string {
  const tn = kg / 1000;
  if (tn < 1) {
    return `${tn.toLocaleString("es-PE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} TN`;
  }
  return `${Math.round(tn).toLocaleString("es-PE")} TN`;
}

export function formatMoneda(value: number | string, moneda: string = "PEN") {
  const n = typeof value === "string" ? Number(value) : value;
  return new Intl.NumberFormat("es-PE", { style: "currency", currency: moneda }).format(n);
}

// Fecha/hora LOCALES del navegador en formato "YYYY-MM-DD" / "HH:MM", listas
// para precargar un <input type="date"> o <input type="time">.
// toISOString() no sirve para esto: da la fecha en UTC, que puede caer un
// día antes o después según la hora local.
export function fechaLocalHoy(): string {
  const hoy = new Date();
  const mes = String(hoy.getMonth() + 1).padStart(2, "0");
  const dia = String(hoy.getDate()).padStart(2, "0");
  return `${hoy.getFullYear()}-${mes}-${dia}`;
}

// "Hoy" calculado en la zona horaria de Perú (America/Lima, UTC-5 todo el
// año), no en la del proceso — a diferencia de fechaLocalHoy (pensada para
// usarse en el navegador, donde "local" ya es la hora de Perú), esta es
// para Server Components/Server Actions: en Vercel el servidor corre en
// UTC, así que `new Date()` ahí puede caer en el día siguiente varias
// horas antes de que en Perú todavía sea "hoy" (ej. 00:30 UTC = 19:30 del
// día anterior en Perú).
export function fechaHoyPeru(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Lima",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

// Día siguiente al de hoy, como valor "YYYY-MM-DD" (igual que
// fechaLocalHoy), saltando domingo -> lunes. Se usa como fecha de entrega
// por defecto al crear una Orden de Compra.
export function fechaLocalManana(): string {
  const manana = new Date();
  manana.setDate(manana.getDate() + 1);
  if (manana.getDay() === 0) manana.setDate(manana.getDate() + 1); // domingo -> lunes
  const mes = String(manana.getMonth() + 1).padStart(2, "0");
  const dia = String(manana.getDate()).padStart(2, "0");
  return `${manana.getFullYear()}-${mes}-${dia}`;
}

// Hoy + N días, como valor "YYYY-MM-DD" (igual que fechaLocalHoy). Se usa
// como valor sugerido por defecto en campos de fecha que el usuario debe
// revisar/confirmar, no como fecha fija.
export function fechaLocalEnDias(dias: number): string {
  const fecha = new Date();
  fecha.setDate(fecha.getDate() + dias);
  const mes = String(fecha.getMonth() + 1).padStart(2, "0");
  const dia = String(fecha.getDate()).padStart(2, "0");
  return `${fecha.getFullYear()}-${mes}-${dia}`;
}

// Convierte una fecha YA GUARDADA (ej. SolicitudPedido.fecha) a "YYYY-MM-DD"
// para precargar un <input type="date"> al editar. A diferencia de
// fechaLocalHoy/fechaLocalEnDias (que arman "ahora" en hora local), acá SÍ
// corresponde usar UTC: estos campos se guardan vía z.coerce.date() de un
// input de fecha, interpretado como medianoche UTC (mismo criterio que
// formatDate(), que también usa timeZone "UTC" para mostrarlos).
export function fechaInputValue(fecha: Date): string {
  return fecha.toISOString().slice(0, 10);
}

export function horaLocalAhora(): string {
  const ahora = new Date();
  const horas = String(ahora.getHours()).padStart(2, "0");
  const minutos = String(ahora.getMinutes()).padStart(2, "0");
  return `${horas}:${minutos}`;
}

// Convierte un filtro "desde"/"hasta" (valores de <input type="date">, ej.
// "2026-09-11") en límites gte/lte para Prisma, anclados al día calendario
// en Perú ("-05:00") en vez de la hora local del proceso de Node — mismo
// criterio que formatDateTime() para fechaIngreso, para que el filtro y lo
// que se muestra en pantalla siempre coincidan sin importar dónde corra el
// servidor.
// Un valor de filtro inválido (URL editada a mano, un enlace viejo, un
// bookmark) no debe tumbar la página con un error de Prisma — se ignora
// como si no se hubiera mandado ese filtro.
function fechaValida(d: Date): Date | undefined {
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export function rangoFechaIngreso(desde?: string, hasta?: string): { gte?: Date; lte?: Date } | undefined {
  const rango: { gte?: Date; lte?: Date } = {};
  if (desde) {
    const d = fechaValida(new Date(`${desde}T00:00:00-05:00`));
    if (d) rango.gte = d;
  }
  if (hasta) {
    const d = fechaValida(new Date(`${hasta}T23:59:59.999-05:00`));
    if (d) rango.lte = d;
  }
  return Object.keys(rango).length > 0 ? rango : undefined;
}

// A diferencia de rangoFechaIngreso, esto filtra fechas "de calendario"
// (fechaCosecha), guardadas como medianoche UTC del día elegido en el
// <input type="date"> (ver comentario de formatDate) — así que el rango se
// ancla en UTC, no en la zona horaria de Perú, para que coincida con cómo
// se guardó.
export function rangoFechaCosecha(desde?: string, hasta?: string): { gte?: Date; lte?: Date } | undefined {
  const rango: { gte?: Date; lte?: Date } = {};
  if (desde) {
    const d = fechaValida(new Date(`${desde}T00:00:00.000Z`));
    if (d) rango.gte = d;
  }
  if (hasta) {
    const d = fechaValida(new Date(`${hasta}T23:59:59.999Z`));
    if (d) rango.lte = d;
  }
  return Object.keys(rango).length > 0 ? rango : undefined;
}

// Semana y año ISO-8601 de una fecha (el año ISO puede diferir del año
// calendario cerca del límite de año, ej. 29-dic puede caer en la semana 1
// del año siguiente). Se usa para agrupar y filtrar los reportes de Acopio
// por semana de cosecha sin que semanas de años distintos choquen entre sí.
export function semanaISOConAnio(fecha: Date): { anio: number; semana: number } {
  const d = new Date(Date.UTC(fecha.getUTCFullYear(), fecha.getUTCMonth(), fecha.getUTCDate()));
  const diaSemana = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - diaSemana);
  const inicioAno = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const semana = Math.ceil(((d.getTime() - inicioAno.getTime()) / 86400000 + 1) / 7);
  return { anio: d.getUTCFullYear(), semana };
}

// Número de semana ISO-8601 (1-53) de una fecha, sin el año. Ver
// semanaISOConAnio si además necesitas distinguir semanas de años distintos.
export function semanaISO(fecha: Date): number {
  return semanaISOConAnio(fecha).semana;
}

// Rango [lunes 00:00, domingo 23:59:59.999] en UTC de una semana ISO dada
// (inverso de semanaISOConAnio), usado para filtrar el reporte de Acopio
// por semana de cosecha. El 4 de enero siempre cae en la semana 1 del año
// ISO correspondiente.
export function rangoSemanaISO(anio: number, semana: number): { gte: Date; lte: Date } {
  const enero4 = new Date(Date.UTC(anio, 0, 4));
  const diaSemanaEnero4 = enero4.getUTCDay() || 7;
  const lunes = new Date(enero4);
  lunes.setUTCDate(enero4.getUTCDate() - diaSemanaEnero4 + 1 + (semana - 1) * 7);
  const domingo = new Date(lunes);
  domingo.setUTCDate(lunes.getUTCDate() + 6);
  domingo.setUTCHours(23, 59, 59, 999);
  return { gte: lunes, lte: domingo };
}
