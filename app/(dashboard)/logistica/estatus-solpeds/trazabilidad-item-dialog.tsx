"use client";

import { useState } from "react";
import { History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCantidad, formatDate, formatMoneda } from "@/lib/utils";
import { ESTADO_APROBACION_LABEL, ESTADO_GENERAL_LABEL, ESTADO_GENERAL_VARIANT, type FilaEstatusSolped } from "@/lib/estatus-solpeds";

// Panel de detalle histórico de UN ítem de Solped (pedido explícito,
// sección 4): abre todo lo ya traído por obtenerEstatusSolpeds para esa
// fila -- no hace falta ninguna consulta nueva al abrir el modal.
export function TrazabilidadItemDialog({ fila }: { fila: FilaEstatusSolped }) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button variant="ghost" size="icon" title="Ver trazabilidad" onClick={() => setOpen(true)}>
        <History className="h-4 w-4" />
      </Button>
      <DialogContent className="sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>
            Trazabilidad — {fila.codigo} · {fila.solpedNumero}
          </DialogTitle>
        </DialogHeader>

        <div className="max-h-[75vh] space-y-6 overflow-y-auto pr-1 text-sm">
          <div>
            <p className="mb-2 font-medium">Estado general</p>
            <Badge variant={ESTADO_GENERAL_VARIANT[fila.estadoGeneral]}>{ESTADO_GENERAL_LABEL[fila.estadoGeneral]}</Badge>
          </div>

          <div>
            <p className="mb-2 font-medium">Datos originales de la SOLPED</p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
              <Campo label="N.º SOLPED" valor={fila.solpedNumero} />
              <Campo label="Fecha de creación" valor={formatDate(fila.fechaCreacion)} />
              <Campo label="Tipo" valor={fila.tipo === "COMPRA" ? "Compra" : "Servicio"} />
              <Campo label="Área" valor={fila.areaDetalle} />
              <Campo label="Usuario solicitante" valor={fila.usuarioGeneradorNombre ?? "—"} />
              <Campo label="Centro de costo" valor={fila.centroCosto} />
              <Campo label="Campo" valor={fila.campo ?? "—"} />
              <Campo label="Cantidad solicitada" valor={`${formatCantidad(fila.cantidadSolicitada)} ${fila.unidadMedida}`} />
              {fila.cerrado && <Campo label="Cerrado" valor={fila.motivoCierre ?? "Sí"} />}
            </div>
          </div>

          <div>
            <p className="mb-2 font-medium">Aprobación</p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
              <Campo label="Estado" valor={ESTADO_APROBACION_LABEL[fila.estadoAprobacion]} />
              <Campo label="Cantidad aprobada" valor={`${formatCantidad(fila.cantidadAprobada)} ${fila.unidadMedida}`} />
              <Campo label="Cantidad rechazada" valor={`${formatCantidad(fila.cantidadRechazada)} ${fila.unidadMedida}`} />
              <Campo label="Usuario que aprobó" valor={fila.usuarioAprobadorNombre ?? "—"} />
              <Campo label="Fecha de aprobación" valor={fila.fechaAprobacion ? formatDate(fila.fechaAprobacion) : "—"} />
            </div>
            {fila.comentarioRechazo && (
              <p className="mt-2 text-muted-foreground">
                <span className="font-medium text-foreground">Observaciones: </span>
                {fila.comentarioRechazo}
              </p>
            )}
          </div>

          <div>
            <p className="mb-2 font-medium">Valorización</p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
              <Campo
                label="Precio referencial SOLPED"
                valor={fila.precioReferencialSolped !== null ? formatMoneda(fila.precioReferencialSolped, "USD") : "Sin precio referencial"}
              />
              <Campo
                label="Valorizado solicitado"
                valor={fila.valorizadoSolicitado !== null ? formatMoneda(fila.valorizadoSolicitado, "USD") : "—"}
              />
              <Campo
                label="Precio unitario OC (prom.)"
                valor={fila.precioUnitarioOcEfectivo !== null ? formatMoneda(fila.precioUnitarioOcEfectivo, "USD") : "—"}
              />
              <Campo label="Valorizado comprado" valor={formatMoneda(fila.valorizadoCompradoUsd, "USD")} />
              <Campo
                label="Valorizado pendiente de compra"
                valor={fila.valorizadoPendienteCompra !== null ? formatMoneda(fila.valorizadoPendienteCompra, "USD") : "—"}
              />
            </div>
          </div>

          <div>
            <p className="mb-2 font-medium">Órdenes de compra/servicio ({fila.ordenes.length})</p>
            {fila.ordenes.length === 0 ? (
              <p className="text-muted-foreground">Todavía no se generó ninguna orden para este ítem.</p>
            ) : (
              <div className="space-y-4">
                {fila.ordenes.map((o) => (
                  <div key={o.ordenCompraItemId} className="rounded-md border p-3">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <span className="font-medium">{o.ocNumero}</span>
                      <Badge variant={o.activa ? "info" : "destructive"}>{o.ocEstado}</Badge>
                      {o.cerrado && <Badge variant="secondary">Posición cerrada</Badge>}
                      <span className="text-muted-foreground">{o.proveedorNombre}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
                      <Campo label="Fecha de generación" valor={formatDate(o.ocFecha)} />
                      <Campo label="Usuario que generó" valor={o.creadoPorNombre ?? "—"} />
                      <Campo label="Usuario que aprobó" valor={o.aprobadoPorNombre ?? "—"} />
                      <Campo label="Fecha de aprobación" valor={o.fechaAprobacion ? formatDate(o.fechaAprobacion) : "—"} />
                      <Campo label="Cantidad" valor={`${formatCantidad(o.cantidad)} ${fila.unidadMedida}`} />
                      <Campo label="Precio unitario" valor={formatMoneda(o.precioUnitario, o.ocMoneda)} />
                      <Campo label="Precio unitario (USD)" valor={formatMoneda(o.precioUnitarioUsd, "USD")} />
                      <Campo label="Subtotal (USD)" valor={formatMoneda(o.subtotalUsd, "USD")} />
                    </div>
                    {o.comentarioRechazo && (
                      <p className="mt-2 text-muted-foreground">
                        <span className="font-medium text-foreground">Motivo: </span>
                        {o.comentarioRechazo}
                      </p>
                    )}
                    {o.firmas.length > 0 && (
                      <div className="mt-2">
                        <p className="text-xs font-medium text-muted-foreground">Firmas de aprobación</p>
                        <ul className="list-inside list-disc">
                          {o.firmas.map((f, i) => (
                            <li key={i}>
                              {f.rol}: {f.estado}
                              {f.usuarioNombre ? ` — ${f.usuarioNombre}` : ""}
                              {f.fecha ? ` (${formatDate(f.fecha)})` : ""}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {o.recepciones.length > 0 && (
                      <div className="mt-2">
                        <p className="mb-1 text-xs font-medium text-muted-foreground">
                          {o.ocCategoria === "SERVICIO" ? "Conformidades de servicio" : "Recepciones en almacén"}
                        </p>
                        <Table containerClassName="max-h-none">
                          <TableHeader>
                            <TableRow>
                              <TableHead>N.º</TableHead>
                              <TableHead>Fecha</TableHead>
                              <TableHead numeric>Cantidad</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {o.recepciones.map((r, i) => (
                              <TableRow key={i}>
                                <TableCell>{r.numero}</TableCell>
                                <TableCell>{formatDate(r.fecha)}</TableCell>
                                <TableCell numeric>{formatCantidad(r.cantidad)}</TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    )}
                    {o.sustentos.length > 0 && (
                      <div className="mt-2">
                        <p className="mb-1 text-xs font-medium text-muted-foreground">Documentos vinculados</p>
                        <ul className="list-inside list-disc">
                          {o.sustentos.map((s) => (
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
                ))}
              </div>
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
