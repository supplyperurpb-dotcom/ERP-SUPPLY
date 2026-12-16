"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, Check, ArrowUp, ArrowDown } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useConfirm } from "@/components/shared/confirm-dialog-provider";
import { AnularOrdenBoton } from "./aprobar-rechazar-botones";
import { firmarOrdenesCompraMasivoAction } from "@/lib/actions/orden-compra-actions";
import { CATEGORIAS_COMPRA, type CategoriaCompraCodigo } from "@/lib/constants/compras";
import type { EstadoDocumento } from "@prisma/client";

const ESTADO_LABEL: Record<EstadoDocumento, string> = {
  BORRADOR: "Borrador",
  PENDIENTE: "Pendiente VB",
  APROBADO: "Aprobada",
  RECHAZADO: "Rechazada",
  ANULADO: "Anulada",
};

const ESTADO_VARIANT: Record<EstadoDocumento, "success" | "destructive" | "secondary"> = {
  BORRADOR: "secondary",
  PENDIENTE: "secondary",
  APROBADO: "success",
  RECHAZADO: "destructive",
  ANULADO: "destructive",
};

export type FilaOrdenCompra = {
  id: string;
  numero: string;
  categoria: "COMPRA" | "SERVICIO";
  categoriaLabel: string;
  proveedorRazonSocial: string;
  estado: EstadoDocumento;
  fecha: string;
  subtotal: string;
  igv: string;
  montoTotal: string;
  /** Código del Comprador que generó la orden (p. ej. "JRUIZ"), o null si no tiene (orden antigua sin creadoPorId). */
  compradorCodigo: string | null;
  /** Nombre completo de quien generó la orden (p. ej. "José Ruiz"), o "—" si no tiene. */
  generadoPorNombre: string;
  puedeAnular: boolean;
  /** Tiene un rol de aprobación especial propio pendiente en esta orden. */
  puedeFirmar: boolean;
};

// Correlativo de "OC-000004669"/"OS-000004670": los últimos dígitos, sin
// importar el prefijo — para que el orden numérico quede correcto aunque
// se mezclen OC y OS (comparar el texto completo agruparía todas las OC
// antes que las OS, por orden alfabético del prefijo).
function correlativo(numero: string): number {
  const match = numero.match(/(\d+)$/);
  return match ? parseInt(match[1], 10) : 0;
}

const POR_PAGINA = 20;
const TODOS_ESTADOS = "__todos__";
const TODAS_CATEGORIAS = "__todas__";
const TODOS_COMPRADORES = "__todos__";

// Filtros/página recordados en sessionStorage (pedido explícito,
// 2026-12-02): al entrar al detalle de una orden y volver con el botón
// "Anterior" (ver AnteriorBoton), esta pantalla debe seguir mostrando los
// mismos filtros y la misma página en la que estaba — incluso si
// aprobar/firmar esa orden invalidó la caché de esta ruta y la obliga a
// montarse de nuevo (lo que reiniciaría estos useState a sus valores por
// defecto si no se guardaran acá). Es solo una conveniencia de UI en este
// navegador: nunca se lee para decidir nada del lado del servidor.
type FiltrosGuardados = {
  busqueda: string;
  filtroEstado: EstadoDocumento | "";
  filtroCategoria: CategoriaCompraCodigo | "";
  filtroComprador: string;
  pagina: number;
  ordenNumero: "asc" | "desc" | null;
};
const CLAVE_FILTROS_GUARDADOS = "oc-lista-filtros";

export function OrdenesCompraTable({ filas }: { filas: FilaOrdenCompra[] }) {
  const [busqueda, setBusqueda] = useState("");
  const [filtroEstado, setFiltroEstado] = useState<EstadoDocumento | "">("");
  const [filtroCategoria, setFiltroCategoria] = useState<CategoriaCompraCodigo | "">("");
  const [filtroComprador, setFiltroComprador] = useState("");
  const [seleccionadas, setSeleccionadas] = useState<string[]>([]);
  const [ordenNumero, setOrdenNumero] = useState<"asc" | "desc" | null>(null);
  const [pagina, setPagina] = useState(1);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const confirmar = useConfirm();

  // Restaura los filtros guardados recién DESPUÉS de montar (nunca en el
  // render inicial): sessionStorage no existe durante el render en el
  // servidor, así que leerlo ahí produciría un mismatch de hidratación.
  useEffect(() => {
    try {
      const crudo = sessionStorage.getItem(CLAVE_FILTROS_GUARDADOS);
      if (!crudo) return;
      const guardados: Partial<FiltrosGuardados> = JSON.parse(crudo);
      if (guardados.busqueda) setBusqueda(guardados.busqueda);
      if (guardados.filtroEstado) setFiltroEstado(guardados.filtroEstado);
      if (guardados.filtroCategoria) setFiltroCategoria(guardados.filtroCategoria);
      if (guardados.filtroComprador) setFiltroComprador(guardados.filtroComprador);
      if (guardados.pagina) setPagina(guardados.pagina);
      if (guardados.ordenNumero) setOrdenNumero(guardados.ordenNumero);
    } catch {
      // Sin acceso a sessionStorage (ventana privada, etc.): la pantalla
      // sigue funcionando con los filtros por defecto.
    }
  }, []);

  useEffect(() => {
    try {
      const filtros: FiltrosGuardados = { busqueda, filtroEstado, filtroCategoria, filtroComprador, pagina, ordenNumero };
      sessionStorage.setItem(CLAVE_FILTROS_GUARDADOS, JSON.stringify(filtros));
    } catch {
      // Igual que arriba: solo se pierde la conveniencia de recordar filtros.
    }
  }, [busqueda, filtroEstado, filtroCategoria, filtroComprador, pagina, ordenNumero]);

  // Opciones del filtro "Comprador": solo los códigos que realmente
  // aparecen en esta lista (no todos los Compradores del sistema), en
  // orden alfabético.
  const compradoresDisponibles = useMemo(
    () => [...new Set(filas.map((f) => f.compradorCodigo).filter((c): c is string => !!c))].sort(),
    [filas]
  );

  const filasFiltradas = useMemo(() => {
    const termino = busqueda.trim().toLowerCase();
    const resultado = filas
      .filter(
        (f) => !termino || f.numero.toLowerCase().includes(termino) || f.proveedorRazonSocial.toLowerCase().includes(termino)
      )
      .filter((f) => !filtroEstado || f.estado === filtroEstado)
      .filter((f) => !filtroCategoria || f.categoria === filtroCategoria)
      .filter((f) => !filtroComprador || f.compradorCodigo === filtroComprador);
    if (!ordenNumero) return resultado;
    return [...resultado].sort((a, b) =>
      ordenNumero === "asc" ? correlativo(a.numero) - correlativo(b.numero) : correlativo(b.numero) - correlativo(a.numero)
    );
  }, [filas, busqueda, filtroEstado, filtroCategoria, filtroComprador, ordenNumero]);

  const totalPaginas = Math.max(1, Math.ceil(filasFiltradas.length / POR_PAGINA));
  const paginaActual = Math.min(pagina, totalPaginas);
  const filasPagina = filasFiltradas.slice((paginaActual - 1) * POR_PAGINA, paginaActual * POR_PAGINA);

  function cambiarBusqueda(valor: string) {
    setBusqueda(valor);
    setPagina(1);
  }

  function cambiarFiltroEstado(valor: string) {
    setFiltroEstado(valor === TODOS_ESTADOS ? "" : (valor as EstadoDocumento));
    setPagina(1);
  }

  function cambiarFiltroCategoria(valor: string) {
    setFiltroCategoria(valor === TODAS_CATEGORIAS ? "" : (valor as CategoriaCompraCodigo));
    setPagina(1);
  }

  function cambiarFiltroComprador(valor: string) {
    setFiltroComprador(valor === TODOS_COMPRADORES ? "" : valor);
    setPagina(1);
  }

  const hayFiltrosActivos = !!busqueda || !!filtroEstado || !!filtroCategoria || !!filtroComprador;

  function limpiarFiltros() {
    setBusqueda("");
    setFiltroEstado("");
    setFiltroCategoria("");
    setFiltroComprador("");
    setPagina(1);
  }

  function alternarOrdenNumero() {
    setOrdenNumero((prev) => (prev === "asc" ? "desc" : "asc"));
    setPagina(1);
  }

  const filasFirmables = useMemo(() => filasFiltradas.filter((f) => f.puedeFirmar), [filasFiltradas]);
  const haySeleccionables = filasFirmables.length > 0;
  const seleccionadasEnVista = seleccionadas.filter((id) => filasFirmables.some((f) => f.id === id));
  const todasSeleccionadas = haySeleccionables && seleccionadasEnVista.length === filasFirmables.length;

  function alternarFila(id: string, marcado: boolean) {
    setSeleccionadas((prev) => (marcado ? [...new Set([...prev, id])] : prev.filter((x) => x !== id)));
  }

  function alternarTodas(marcado: boolean) {
    setSeleccionadas((prev) => {
      const idsVista = filasFirmables.map((f) => f.id);
      if (marcado) return [...new Set([...prev, ...idsVista])];
      return prev.filter((id) => !idsVista.includes(id));
    });
  }

  async function handleAprobarSeleccionadas() {
    const numeros = filas.filter((f) => seleccionadasEnVista.includes(f.id)).map((f) => f.numero);
    if (!(await confirmar(`¿Aprobar ${numeros.length} orden(es)? ${numeros.join(", ")}`))) return;
    startTransition(async () => {
      const resultado = await firmarOrdenesCompraMasivoAction(seleccionadasEnVista);
      if (resultado.aprobadas > 0) toast.success(`${resultado.aprobadas} orden(es) aprobada(s)`);
      for (const error of resultado.errores) toast.error(error);
      setSeleccionadas([]);
      router.refresh();
    });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative max-w-sm flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Buscar por número de OC/OS o proveedor..."
              value={busqueda}
              onChange={(e) => cambiarBusqueda(e.target.value)}
              className="pl-8"
            />
          </div>
          <Select value={filtroEstado || TODOS_ESTADOS} onValueChange={cambiarFiltroEstado}>
            <SelectTrigger className="w-44">
              <SelectValue placeholder="Estatus" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={TODOS_ESTADOS}>Todos los estatus</SelectItem>
              {(Object.keys(ESTADO_LABEL) as EstadoDocumento[]).map((estado) => (
                <SelectItem key={estado} value={estado}>
                  {ESTADO_LABEL[estado]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={filtroCategoria || TODAS_CATEGORIAS} onValueChange={cambiarFiltroCategoria}>
            <SelectTrigger className="w-40">
              <SelectValue placeholder="Categoría" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={TODAS_CATEGORIAS}>Todas las categorías</SelectItem>
              {CATEGORIAS_COMPRA.map((c) => (
                <SelectItem key={c.valor} value={c.valor}>
                  {c.nombre}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {compradoresDisponibles.length > 0 && (
            <Select value={filtroComprador || TODOS_COMPRADORES} onValueChange={cambiarFiltroComprador}>
              <SelectTrigger className="w-40">
                <SelectValue placeholder="Comprador" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={TODOS_COMPRADORES}>Todos los compradores</SelectItem>
                {compradoresDisponibles.map((codigo) => (
                  <SelectItem key={codigo} value={codigo}>
                    {codigo}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {hayFiltrosActivos && (
            <Button type="button" variant="ghost" size="sm" onClick={limpiarFiltros}>
              Anular filtros
            </Button>
          )}
        </div>
        {seleccionadasEnVista.length > 0 && (
          <Button disabled={pending} onClick={handleAprobarSeleccionadas}>
            <Check className="mr-2 h-4 w-4" />
            Aprobar seleccionadas ({seleccionadasEnVista.length})
          </Button>
        )}
      </div>

      {filasFiltradas.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          No se encontró ninguna orden que coincida con &quot;{busqueda}&quot;.
        </p>
      ) : (
        <Table containerClassName="min-h-0 max-h-none flex-1 rounded-md border">
          <TableHeader className="sticky top-0 z-10 bg-background">
            <TableRow>
              <TableHead>
                <button
                  type="button"
                  className="flex items-center gap-1 hover:text-foreground"
                  onClick={alternarOrdenNumero}
                  title="Ordenar por correlativo"
                >
                  Número
                  {ordenNumero === "asc" ? (
                    <ArrowUp className="h-3.5 w-3.5" />
                  ) : ordenNumero === "desc" ? (
                    <ArrowDown className="h-3.5 w-3.5" />
                  ) : (
                    <ArrowUp className="h-3.5 w-3.5 opacity-30" />
                  )}
                </button>
              </TableHead>
              <TableHead>Categoría</TableHead>
              <TableHead>Proveedor</TableHead>
              <TableHead>Generado por</TableHead>
              <TableHead>Estatus</TableHead>
              <TableHead>Fecha</TableHead>
              <TableHead className="text-right">Subtotal</TableHead>
              <TableHead className="text-right">IGV</TableHead>
              <TableHead className="text-right">Monto total</TableHead>
              <TableHead className="text-right">Acciones</TableHead>
              {haySeleccionables && (
                <TableHead className="text-center">
                  <Checkbox
                    checked={todasSeleccionadas}
                    onCheckedChange={(marcado) => alternarTodas(!!marcado)}
                    aria-label="Seleccionar todas las aprobables"
                  />
                </TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {filasPagina.map((f) => (
              <TableRow key={f.id}>
                <TableCell className="font-medium">{f.numero}</TableCell>
                <TableCell>
                  <Badge variant={f.categoria === "SERVICIO" ? "secondary" : "success"}>{f.categoriaLabel}</Badge>
                </TableCell>
                <TableCell>{f.proveedorRazonSocial}</TableCell>
                <TableCell>{f.generadoPorNombre}</TableCell>
                <TableCell>
                  <Badge variant={ESTADO_VARIANT[f.estado]}>{ESTADO_LABEL[f.estado]}</Badge>
                </TableCell>
                <TableCell>{f.fecha}</TableCell>
                <TableCell className="text-right">{f.subtotal}</TableCell>
                <TableCell className="text-right">{f.igv}</TableCell>
                <TableCell className="text-right font-medium">{f.montoTotal}</TableCell>
                <TableCell>
                  <div className="flex flex-wrap justify-end gap-1">
                    {f.puedeAnular && <AnularOrdenBoton id={f.id} numero={f.numero} />}
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/logistica/ordenes-compra/${f.id}`}>Ver</Link>
                    </Button>
                  </div>
                </TableCell>
                {haySeleccionables && (
                  <TableCell className="text-center">
                    {f.puedeFirmar && (
                      <Checkbox
                        checked={seleccionadas.includes(f.id)}
                        onCheckedChange={(marcado) => alternarFila(f.id, !!marcado)}
                        aria-label={`Seleccionar ${f.numero} para aprobar`}
                      />
                    )}
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {filasFiltradas.length > 0 && (
        <div className="flex shrink-0 items-center justify-between gap-3 text-sm text-muted-foreground">
          <p>
            {filasFiltradas.length} orden{filasFiltradas.length === 1 ? "" : "es"} · Página {paginaActual} de {totalPaginas}
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={paginaActual <= 1}
              onClick={() => setPagina((p) => p - 1)}
            >
              Anterior
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={paginaActual >= totalPaginas}
              onClick={() => setPagina((p) => p + 1)}
            >
              Siguiente
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
