"use client";

import { useMemo, useState } from "react";
import { SectionCard } from "@/components/ui/cards/section-card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { formatCantidad } from "@/lib/utils";
import { ValorBadge } from "../liquidaciones/valor-badge";
import { colorBadgeMercado } from "../liquidaciones/badge-colores";
import type { FilaDetalleEmbarque } from "@/lib/comex/dashboard-embarques";

const POR_PAGINA = 20;

const ETIQUETA_ESTADO: Record<string, string> = {
  ARRIBADO: "Arribado",
  "EN TRANSITO": "En tránsito",
};

const ETIQUETA_TRANSPORTE: Record<string, string> = {
  MARITIMO: "Marítimo",
  AEREO: "Aéreo",
};

function formatFecha(d: Date | null): string {
  return d ? d.toLocaleDateString("es-PE") : "—";
}

// Detalle por PO (un embarque = una PO) — Naviera/Contenedor/BL/ETD/ETA/ATA
// salen de HistoricalBilling (cruzadas por PO en page.tsx, ver
// dashboard-embarques.ts); no incluye N° embarque/Factura/Buque (pedido
// explícito) ni Pallets/Cajas (no existen en ninguna de las 2 fuentes). TT
// (Tiempo de Tránsito, en días) = ATA - ETD si ya arribó, si no ETA - ETD.
// Paginado de a 20, encabezado fijo con scroll propio (horizontal y
// vertical, por el ancho de la tabla) — mismo patrón que Liquidaciones.
export function DetalleEmbarquesTabla({ filas }: { filas: FilaDetalleEmbarque[] }) {
  const [pagina, setPagina] = useState(1);
  const totalPaginas = Math.max(1, Math.ceil(filas.length / POR_PAGINA));
  const paginaSegura = Math.min(pagina, totalPaginas);
  const filasPagina = useMemo(
    () => filas.slice((paginaSegura - 1) * POR_PAGINA, paginaSegura * POR_PAGINA),
    [filas, paginaSegura]
  );

  return (
    <SectionCard
      title="Detalle de embarques"
      actions={
        filas.length > 0 && (
          <p className="text-sm text-muted-foreground">
            {filas.length} embarque{filas.length === 1 ? "" : "s"}
          </p>
        )
      }
    >
      {filas.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Sin datos para este filtro.</p>
      ) : (
        <>
          <Table containerClassName="max-h-[520px] overflow-auto rounded-md border">
            <TableHeader className="sticky top-0 z-10 bg-background">
              <TableRow>
                <TableHead>PO</TableHead>
                <TableHead>Mercado</TableHead>
                <TableHead>Transporte</TableHead>
                <TableHead>Naviera</TableHead>
                <TableHead>Contenedor</TableHead>
                <TableHead>BL</TableHead>
                <TableHead>ETD</TableHead>
                <TableHead>ETA</TableHead>
                <TableHead>ATA</TableHead>
                <TableHead numeric>TT</TableHead>
                <TableHead numeric>Kg</TableHead>
                <TableHead>Estado</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filasPagina.map((f) => (
                <TableRow key={f.po}>
                  <TableCell>{f.po}</TableCell>
                  <TableCell>
                    <ValorBadge color={colorBadgeMercado(f.mercado)}>{f.mercado}</ValorBadge>
                  </TableCell>
                  <TableCell>{ETIQUETA_TRANSPORTE[f.transportMode] ?? f.transportMode}</TableCell>
                  <TableCell>{f.naviera ?? "—"}</TableCell>
                  <TableCell>{f.contenedor ?? "—"}</TableCell>
                  <TableCell>{f.bl ?? "—"}</TableCell>
                  <TableCell>{formatFecha(f.etd)}</TableCell>
                  <TableCell>{formatFecha(f.eta)}</TableCell>
                  <TableCell>{formatFecha(f.ata)}</TableCell>
                  <TableCell numeric>{f.ttDias !== null ? `${f.ttDias} d` : "—"}</TableCell>
                  <TableCell numeric>{formatCantidad(f.kg)} kg</TableCell>
                  <TableCell>{ETIQUETA_ESTADO[f.statusEmbarque] ?? f.statusEmbarque}</TableCell>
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
