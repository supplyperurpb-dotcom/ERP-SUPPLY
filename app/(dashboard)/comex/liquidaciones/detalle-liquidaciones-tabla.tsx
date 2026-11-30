"use client";

import { useMemo, useState } from "react";
import { SectionCard } from "@/components/ui/cards/section-card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn, formatMoneda, formatCantidad } from "@/lib/utils";
import { colorBadgeMercado, colorBadgeEtiqueta, colorBadgeFormato } from "./badge-colores";
import { ValorBadge } from "./valor-badge";
import type { FilaDetalleLiquidacion } from "@/lib/comex/dashboard-liquidaciones";

// Verde = se liquidó más caro de lo facturado (ganancia), rojo = más
// barato (pérdida) — mismo criterio de signo que calcularImpactoLiquidacion.
function colorDiferencia(valor: number): string | undefined {
  if (valor > 0) return "text-emerald-600";
  if (valor < 0) return "text-red-600";
  return undefined;
}

const POR_PAGINA = 20;
const TODOS = "__todos__";

// Detalle línea por línea de lo ya liquidado — sin columna de Fecha ni de
// Factura (pedido explícito: ese dato no vive en facturacion_exportacion).
// Filtrable por PO (lista desplegable con búsqueda por coincidencia, ver
// Combobox), Mercado y Etiqueta (listas cerradas, solo con los valores que
// realmente aparecen en `filas`). Paginado de a 20 filas; dentro de cada
// página, el encabezado (y el bloque de filtros, que queda fuera del
// contenedor con scroll) se mantienen fijos mientras las filas se
// desplazan con su propia barra de scroll (pedido explícito).
export function DetalleLiquidacionesTabla({ filas }: { filas: FilaDetalleLiquidacion[] }) {
  const [po, setPo] = useState("");
  const [mercado, setMercado] = useState("");
  const [etiqueta, setEtiqueta] = useState("");
  const [pagina, setPagina] = useState(1);

  const pos = useMemo(() => [...new Set(filas.map((f) => f.po))].sort(), [filas]);
  const mercados = useMemo(() => [...new Set(filas.map((f) => f.mercado))].sort(), [filas]);
  const etiquetas = useMemo(() => [...new Set(filas.map((f) => f.etiqueta))].sort(), [filas]);

  const filasFiltradas = useMemo(() => {
    return filas.filter((f) => (!po || f.po === po) && (!mercado || f.mercado === mercado) && (!etiqueta || f.etiqueta === etiqueta));
  }, [filas, po, mercado, etiqueta]);

  const totalPaginas = Math.max(1, Math.ceil(filasFiltradas.length / POR_PAGINA));
  const paginaSegura = Math.min(pagina, totalPaginas);
  const filasPagina = useMemo(
    () => filasFiltradas.slice((paginaSegura - 1) * POR_PAGINA, paginaSegura * POR_PAGINA),
    [filasFiltradas, paginaSegura]
  );

  function actualizarFiltro(setter: (v: string) => void, valor: string) {
    setter(valor);
    setPagina(1);
  }

  // Subtotal de Impacto y Valor neto (USD) — pedido explícito: sobre todas
  // las filas filtradas, no solo la página actual.
  const subtotalImpacto = useMemo(() => filasFiltradas.reduce((acc, f) => acc + f.impactoUsd, 0), [filasFiltradas]);
  const subtotalValor = useMemo(() => filasFiltradas.reduce((acc, f) => acc + f.valor, 0), [filasFiltradas]);

  return (
    <SectionCard
      title="Detalle de liquidaciones"
      actions={
        filasFiltradas.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span className="text-muted-foreground">
              {filasFiltradas.length} liquidación{filasFiltradas.length === 1 ? "" : "es"}
            </span>
            <span className={cn("font-medium", colorDiferencia(subtotalImpacto))}>
              Impacto: {formatMoneda(subtotalImpacto, "USD")}
            </span>
            <span className="font-medium text-foreground">Valor neto: {formatMoneda(subtotalValor, "USD")}</span>
          </div>
        )
      }
    >
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Combobox
          items={pos}
          value={po}
          onSelect={(p) => actualizarFiltro(setPo, p)}
          itemKey={(p) => p}
          matchValue={(p) => p}
          searchValue={(p) => p}
          renderItem={(p) => p}
          placeholder="Filtrar por PO..."
          searchPlaceholder="Buscar PO..."
          ancho={420}
          extraOption={{ label: "Todos los PO", value: "", onSelect: () => actualizarFiltro(setPo, "") }}
        />
        <Select value={mercado || TODOS} onValueChange={(v) => actualizarFiltro(setMercado, v === TODOS ? "" : v)}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Mercado" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={TODOS}>Todos los mercados</SelectItem>
            {mercados.map((m) => (
              <SelectItem key={m} value={m}>
                {m}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={etiqueta || TODOS} onValueChange={(v) => actualizarFiltro(setEtiqueta, v === TODOS ? "" : v)}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Etiqueta" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={TODOS}>Todas las etiquetas</SelectItem>
            {etiquetas.map((e) => (
              <SelectItem key={e} value={e}>
                {e}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {(po || mercado || etiqueta) && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setPo("");
              setMercado("");
              setEtiqueta("");
              setPagina(1);
            }}
          >
            Limpiar filtros
          </Button>
        )}
      </div>

      {filasFiltradas.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Sin liquidaciones para este filtro.</p>
      ) : (
        <>
          <Table containerClassName="max-h-[520px] overflow-auto rounded-md border">
            <TableHeader className="sticky top-0 z-10 bg-background">
              <TableRow>
                <TableHead>PO</TableHead>
                <TableHead>Mercado</TableHead>
                <TableHead>Formato</TableHead>
                <TableHead>Etiqueta</TableHead>
                <TableHead numeric>Kg</TableHead>
                <TableHead numeric>Precio Facturado</TableHead>
                <TableHead numeric>Precio Liquidado</TableHead>
                <TableHead numeric>Diferencia/kg</TableHead>
                <TableHead numeric>Impacto (USD)</TableHead>
                <TableHead numeric>Diferencia %</TableHead>
                <TableHead numeric>Valor neto (USD)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filasPagina.map((f, i) => (
                <TableRow key={`${f.po}-${f.mercado}-${f.etiqueta}-${i}`}>
                  <TableCell>{f.po}</TableCell>
                  <TableCell>
                    <ValorBadge color={colorBadgeMercado(f.mercado)}>{f.mercado}</ValorBadge>
                  </TableCell>
                  <TableCell>
                    <ValorBadge color={colorBadgeFormato(f.formato)}>{f.formato}</ValorBadge>
                  </TableCell>
                  <TableCell>
                    <ValorBadge color={colorBadgeEtiqueta(f.etiqueta)}>{f.etiqueta}</ValorBadge>
                  </TableCell>
                  <TableCell numeric>{formatCantidad(f.kg)} kg</TableCell>
                  <TableCell numeric>{formatMoneda(f.precioFacturado, "USD")}</TableCell>
                  <TableCell numeric>{formatMoneda(f.precio, "USD")}</TableCell>
                  <TableCell numeric className={cn(colorDiferencia(f.diferenciaPorKg))}>
                    {formatMoneda(f.diferenciaPorKg, "USD")}
                  </TableCell>
                  <TableCell numeric className={cn(colorDiferencia(f.impactoUsd))}>
                    {formatMoneda(f.impactoUsd, "USD")}
                  </TableCell>
                  <TableCell numeric className={cn(colorDiferencia(f.diferenciaPct ?? 0))}>
                    {f.diferenciaPct !== null ? `${f.diferenciaPct.toFixed(1)}%` : "—"}
                  </TableCell>
                  <TableCell numeric>{formatMoneda(f.valor, "USD")}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {totalPaginas > 1 && (
            <div className="mt-3 flex items-center justify-between">
              <Button variant="outline" size="sm" disabled={paginaSegura <= 1} onClick={() => setPagina(paginaSegura - 1)}>
                Anterior
              </Button>
              <p className="text-sm text-muted-foreground">
                Página {paginaSegura} de {totalPaginas}
              </p>
              <Button variant="outline" size="sm" disabled={paginaSegura >= totalPaginas} onClick={() => setPagina(paginaSegura + 1)}>
                Siguiente
              </Button>
            </div>
          )}
        </>
      )}
    </SectionCard>
  );
}
