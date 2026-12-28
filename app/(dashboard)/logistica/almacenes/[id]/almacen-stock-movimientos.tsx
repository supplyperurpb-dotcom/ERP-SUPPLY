"use client";

import { useState } from "react";
import Link from "next/link";
import { Download, FileText, PackagePlus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { Input } from "@/components/ui/input";
import type { FilaReporteStock, FilaMovimientoAlmacen } from "@/lib/stock-almacen";
import { ReporteStockTable } from "../../inventario/reporte-stock-table";
import { HistorialMovimientosTable } from "./historial-movimientos-table";

// Un solo buscador para "Stock actual" e "Historial de movimientos"
// (pedido explícito, 2026-11-26) — antes cada tabla tenía su propio
// filtro (la de movimientos ni siquiera tenía uno).
export function AlmacenStockMovimientos({
  almacenId,
  stock,
  movimientos,
  esCombustible,
}: {
  almacenId: string;
  stock: FilaReporteStock[];
  movimientos: FilaMovimientoAlmacen[];
  /** Muestra la columna Placa en el historial (Consumo de un almacén de categoría Combustible). */
  esCombustible: boolean;
}) {
  const [busqueda, setBusqueda] = useState("");

  return (
    <>
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold">Stock actual</h2>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href={`/api/pdf/almacenes/${almacenId}/inventario-ht`} target="_blank" rel="noopener noreferrer">
                <FileText className="mr-2 h-4 w-4" />
                Exportar HT
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/api/excel/almacenes/${almacenId}/stock`}>
                <Download className="mr-2 h-4 w-4" />
                Exportar a Excel
              </Link>
            </Button>
          </div>
        </div>
        <div className="space-y-3">
          <div className="relative max-w-sm">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Buscar por código, producto, proveedor o lote..."
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className="pl-8"
            />
          </div>
          {stock.length === 0 ? (
            <EmptyState
              icono={PackagePlus}
              titulo="Sin stock registrado"
              descripcion="Registra un ingreso para este almacén y aparecerá aquí."
            />
          ) : (
            <ReporteStockTable filas={stock} ocultarColumnaAlmacen busquedaExterna={busqueda} />
          )}
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold">Historial de movimientos</h2>
          <Button variant="outline" size="sm" asChild>
            <Link href={`/api/excel/almacenes/${almacenId}/movimientos`}>
              <Download className="mr-2 h-4 w-4" />
              Exportar a Excel
            </Link>
          </Button>
        </div>
        <HistorialMovimientosTable filas={movimientos} busqueda={busqueda} esCombustible={esCombustible} />
      </section>
    </>
  );
}
