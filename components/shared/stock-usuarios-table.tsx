"use client";

import { useMemo, useState } from "react";
import { Copy, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCantidad, formatDate } from "@/lib/utils";
import type { FilaStockUsuarios } from "@/lib/stock-almacen";

const FAMILIAS = ["Agroquímico", "Fertilizante", "Ósmosis", "Suministros"] as const;
const POR_PAGINA = 20;

// Vista de solo lectura, sin precio ni valorización (pedido explícito,
// 2026-12-04) — la usan tanto la pestaña "Stock Usuarios" de Inventario
// (con el botón para copiar el enlace público) como /stock-usuarios en sí
// (sin ese botón: no tiene sentido copiarse a sí misma).
export function StockUsuariosTable({ filas, urlPublicaPath }: { filas: FilaStockUsuarios[]; urlPublicaPath?: string }) {
  const [busqueda, setBusqueda] = useState("");
  const [familia, setFamilia] = useState<string>("TODAS");
  const [pagina, setPagina] = useState(1);

  const filasFiltradas = useMemo(() => {
    const termino = busqueda.trim().toLowerCase();
    return filas.filter((f) => {
      const coincideFamilia = familia === "TODAS" || f.familia === familia;
      const coincideBusqueda = !termino || f.codigo.toLowerCase().includes(termino) || f.descripcion.toLowerCase().includes(termino);
      return coincideFamilia && coincideBusqueda;
    });
  }, [filas, busqueda, familia]);

  const totalPaginas = Math.max(1, Math.ceil(filasFiltradas.length / POR_PAGINA));
  const paginaActual = Math.min(pagina, totalPaginas);
  const filasPagina = filasFiltradas.slice((paginaActual - 1) * POR_PAGINA, paginaActual * POR_PAGINA);

  async function copiarUrl() {
    const url = `${window.location.origin}${urlPublicaPath}`;
    await navigator.clipboard.writeText(url);
    toast.success("URL copiada", { description: url });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Buscar por código o producto..."
            value={busqueda}
            onChange={(e) => {
              setBusqueda(e.target.value);
              setPagina(1);
            }}
            className="pl-8"
          />
        </div>
        <Select
          value={familia}
          onValueChange={(v) => {
            setFamilia(v);
            setPagina(1);
          }}
        >
          <SelectTrigger className="w-[200px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="TODAS">Todas las familias</SelectItem>
            {FAMILIAS.map((f) => (
              <SelectItem key={f} value={f}>
                {f}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {urlPublicaPath && (
          <Button type="button" variant="outline" onClick={copiarUrl} className="ml-auto">
            <Copy className="mr-2 h-4 w-4" />
            Copiar URL
          </Button>
        )}
      </div>

      {filasFiltradas.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Ningún producto coincide con el filtro elegido.</p>
      ) : (
        <>
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader className="bg-muted/40">
                <TableRow>
                  <TableHead>Familia</TableHead>
                  <TableHead>Código</TableHead>
                  <TableHead>Producto</TableHead>
                  <TableHead>Lote</TableHead>
                  <TableHead>F. Producción</TableHead>
                  <TableHead>F. Vencimiento</TableHead>
                  <TableHead>UM</TableHead>
                  <TableHead className="text-right">Cantidad</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filasPagina.map((f, i) => (
                  <TableRow key={`${f.codigo}-${f.lote ?? "sinlote"}-${i}`}>
                    <TableCell>{f.familia}</TableCell>
                    <TableCell className="font-medium">{f.codigo}</TableCell>
                    <TableCell>{f.descripcion}</TableCell>
                    <TableCell>{f.lote ?? "—"}</TableCell>
                    <TableCell>{f.fechaProduccion ? formatDate(f.fechaProduccion) : "—"}</TableCell>
                    <TableCell>{f.fechaVencimiento ? formatDate(f.fechaVencimiento) : "—"}</TableCell>
                    <TableCell>{f.unidadMedida}</TableCell>
                    <TableCell className="text-right">{formatCantidad(f.cantidad)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
            <p>
              {filasFiltradas.length} fila{filasFiltradas.length === 1 ? "" : "s"} · Página {paginaActual} de {totalPaginas}
            </p>
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" disabled={paginaActual <= 1} onClick={() => setPagina((p) => p - 1)}>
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
        </>
      )}
    </div>
  );
}
