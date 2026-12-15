"use client";

import { useState } from "react";
import { History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCantidad, formatDate, formatMoneda } from "@/lib/utils";
import { ESTADO_GENERAL_OC_LABEL, ESTADO_GENERAL_OC_VARIANT, type FilaEstatusOC } from "@/lib/estatus-ordenes-compra";

// Mismo patrón que TrazabilidadItemDialog de Estatus Solpeds (app/(dashboard)/
// logistica/estatus-solpeds/trazabilidad-item-dialog.tsx): todo lo que
// muestra ya vino en la misma fila, no hace falta ninguna consulta nueva.
export function TrazabilidadItemDialog({ fila }: { fila: FilaEstatusOC }) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button variant="ghost" size="icon" title="Ver trazabilidad" onClick={() => setOpen(true)}>
        <History className="h-4 w-4" />
      </Button>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>
            Trazabilidad — {fila.codigo} · {fila.ocNumero}
          </DialogTitle>
        </DialogHeader>

        <div className="max-h-[75vh] space-y-6 overflow-y-auto pr-1 text-sm">
          <div>
            <p className="mb-2 font-medium">Estado general</p>
            <Badge variant={ESTADO_GENERAL_OC_VARIANT[fila.estadoGeneral]}>{ESTADO_GENERAL_OC_LABEL[fila.estadoGeneral]}</Badge>
          </div>

          <div>
            <p className="mb-2 font-medium">Orden de compra/servicio</p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
              <Campo label="N.º OC/OS" valor={fila.ocNumero} />
              <Campo label="Tipo" valor={fila.ocCategoria === "COMPRA" ? "Compra" : "Servicio"} />
              <Campo label="Estado de la orden" valor={fila.ocEstado} />
              <Campo label="Fecha de generación" valor={formatDate(fila.ocFecha)} />
              <Campo label="Proveedor" valor={fila.proveedorNombre} />
              <Campo label="Usuario que generó" valor={fila.usuarioGeneroNombre ?? "—"} />
              <Campo label="Usuario que aprobó" valor={fila.usuarioAproboNombre ?? "—"} />
              <Campo label="Fecha de aprobación" valor={fila.fechaAprobacion ? formatDate(fila.fechaAprobacion) : "—"} />
              <Campo label="Centro de costo" valor={fila.centroCosto} />
              <Campo label="Campo" valor={fila.campo ?? "—"} />
              <Campo label="Cantidad" valor={`${formatCantidad(fila.cantidad)} ${fila.unidadMedida}`} />
              <Campo label="Precio unitario" valor={formatMoneda(fila.precioUnitario, fila.ocMoneda)} />
              {fila.cerrado && <Campo label="Posición cerrada" valor={fila.motivoCierre ?? "Sí"} />}
            </div>
            {fila.comentarioRechazo && (
              <p className="mt-2 text-muted-foreground">
                <span className="font-medium text-foreground">Motivo de rechazo/anulación: </span>
                {fila.comentarioRechazo}
              </p>
            )}
            {fila.firmas.length > 0 && (
              <div className="mt-2">
                <p className="text-xs font-medium text-muted-foreground">Firmas de aprobación</p>
                <ul className="list-inside list-disc">
                  {fila.firmas.map((f, i) => (
                    <li key={i}>
                      {f.rol}: {f.estado}
                      {f.usuarioNombre ? ` — ${f.usuarioNombre}` : ""}
                      {f.fecha ? ` (${formatDate(f.fecha)})` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {fila.sustentos.length > 0 && (
              <div className="mt-2">
                <p className="mb-1 text-xs font-medium text-muted-foreground">Documentos vinculados</p>
                <ul className="list-inside list-disc">
                  {fila.sustentos.map((s) => (
                    <li key={s.id}>
                      <a
                        className="text-primary underline"
                        href={`/api/logistica/ordenes-compra/sustento/${s.id}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {s.nombreArchivo}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div>
            <p className="mb-2 font-medium">Origen</p>
            {fila.solpedNumero ? (
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
                <Campo label="N.º SOLPED" valor={fila.solpedNumero} />
                <Campo label="Fecha de solicitud" valor={fila.fechaSolicitud ? formatDate(fila.fechaSolicitud) : "—"} />
                <Campo label="Usuario solicitante" valor={fila.usuarioSolicitanteNombre ?? "—"} />
                <Campo
                  label="Cantidad solicitada original"
                  valor={fila.cantidadSolicitadaOriginal !== null ? `${formatCantidad(fila.cantidadSolicitadaOriginal)} ${fila.unidadMedida}` : "—"}
                />
              </div>
            ) : (
              <p className="text-muted-foreground">Orden Directa — no viene de ninguna Solicitud de Pedido.</p>
            )}
          </div>

          <div>
            <p className="mb-2 font-medium">Valorización</p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
              <Campo label="Precio unitario (USD)" valor={formatMoneda(fila.precioUnitarioUsd, "USD")} />
              <Campo label="Subtotal (USD)" valor={formatMoneda(fila.subtotalUsd, "USD")} />
              <Campo label="Valorizado atendido (USD)" valor={formatMoneda(fila.valorizadoAtendidoUsd, "USD")} />
              <Campo label="Valorizado pendiente (USD)" valor={formatMoneda(fila.valorizadoPendienteUsd, "USD")} />
            </div>
          </div>

          <div>
            <p className="mb-2 font-medium">{fila.ocCategoria === "SERVICIO" ? "Conformidades de servicio" : "Recepciones en almacén"}</p>
            {fila.recepciones.length === 0 ? (
              <p className="text-muted-foreground">Todavía no se registró ninguna atención para este ítem.</p>
            ) : (
              <Table containerClassName="max-h-none">
                <TableHeader>
                  <TableRow>
                    <TableHead>N.º</TableHead>
                    <TableHead>Fecha</TableHead>
                    <TableHead numeric>Cantidad</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {fila.recepciones.map((r, i) => (
                    <TableRow key={i}>
                      <TableCell>{r.numero}</TableCell>
                      <TableCell>{formatDate(r.fecha)}</TableCell>
                      <TableCell numeric>{formatCantidad(r.cantidad)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Campo({ label, valor }: { label: string; valor: string }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p>{valor}</p>
    </div>
  );
}
