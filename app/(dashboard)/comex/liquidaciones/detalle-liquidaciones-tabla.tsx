"use client";

import { useMemo, useState } from "react";
import { SectionCard } from "@/components/ui/cards/section-card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { formatMoneda, formatCantidad } from "@/lib/utils";
import type { FilaDetalleLiquidacion } from "@/lib/comex/dashboard-liquidaciones";

const POR_PAGINA = 40;

// Detalle línea por línea de lo ya liquidado — sin columna de Factura
// (pedido explícito: ese dato no vive en facturacion_exportacion). Paginado
// de a 40 filas, mismo patrón que la tabla de Órdenes de Compra.
export function DetalleLiquidacionesTabla({ filas }: { filas: FilaDetalleLiquidacion[] }) {
  const [pagina, setPagina] = useState(1);
  const totalPaginas = Math.max(1, Math.ceil(filas.length / POR_PAGINA));
  const paginaSegura = Math.min(pagina, totalPaginas);
  const filasPagina = useMemo(
    () => filas.slice((paginaSegura - 1) * POR_PAGINA, paginaSegura * POR_PAGINA),
    [filas, paginaSegura]
  );

  return (
    <SectionCard
      title="Detalle de liquidaciones"
      actions={
        filas.length > 0 && (
          <p className="text-sm text-muted-foreground">
            {filas.length} liquidación{filas.length === 1 ? "" : "es"}
          </p>
        )
      }
    >
      {filas.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Sin liquidaciones para este filtro.</p>
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>PO</TableHead>
                <TableHead>Mercado</TableHead>
                <TableHead>Etiqueta</TableHead>
                <TableHead numeric>Kg</TableHead>
                <TableHead numeric>Precio USD/kg</TableHead>
                <TableHead numeric>Valor neto (USD)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filasPagina.map((f, i) => (
                <TableRow key={`${f.po}-${f.mercado}-${f.etiqueta}-${i}`}>
                  <TableCell>{f.fecha.toLocaleDateString("es-PE")}</TableCell>
                  <TableCell>{f.po}</TableCell>
                  <TableCell>{f.mercado}</TableCell>
                  <TableCell>{f.etiqueta}</TableCell>
                  <TableCell numeric>{formatCantidad(f.kg)} kg</TableCell>
                  <TableCell numeric>{formatMoneda(f.precio, "USD")}</TableCell>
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
