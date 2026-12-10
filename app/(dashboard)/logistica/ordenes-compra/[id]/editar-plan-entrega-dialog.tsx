"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { editarPlanEntregaOrdenCompraAction } from "@/lib/actions/orden-compra-actions";
import type { FilaEntregaProgramada } from "../programa-entregas-step";

export type ItemPlanEntrega = {
  id: string;
  codigo: string;
  descripcion: string;
  unidadMedida: string;
  cantidad: number;
  entregas: FilaEntregaProgramada[];
};

function filaVacia(): FilaEntregaProgramada {
  return { cantidad: "", fechaTentativa: "" };
}

// Botón + diálogo para reprogramar el plan de entregas de una OC/OS ya
// creada, incluso con la orden ya APROBADA (pedido explícito, 2026-12-10)
// — a diferencia de "Editar" (que solo funciona en BORRADOR/PENDIENTE y
// toca toda la orden), esto solo reemplaza cantidad/fecha tentativa de
// cada entrega, nunca el resto de la línea ni de la orden. Mismo patrón de
// edición por línea que ProgramaEntregasStep, pero en un diálogo en vez de
// un paso del wizard de creación.
export function EditarPlanEntregaDialog({
  ordenId,
  numero,
  items,
}: {
  ordenId: string;
  numero: string;
  items: ItemPlanEntrega[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [entregasPorItem, setEntregasPorItem] = useState<Record<string, FilaEntregaProgramada[]>>({});

  function abrir() {
    setEntregasPorItem(Object.fromEntries(items.map((item) => [item.id, item.entregas])));
    setOpen(true);
  }

  function agregarEntrega(key: string) {
    setEntregasPorItem((prev) => ({ ...prev, [key]: [...(prev[key] ?? []), filaVacia()] }));
  }

  function actualizarEntrega(key: string, index: number, cambios: Partial<FilaEntregaProgramada>) {
    setEntregasPorItem((prev) => ({
      ...prev,
      [key]: (prev[key] ?? []).map((e, i) => (i === index ? { ...e, ...cambios } : e)),
    }));
  }

  function quitarEntrega(key: string, index: number) {
    setEntregasPorItem((prev) => ({ ...prev, [key]: (prev[key] ?? []).filter((_, i) => i !== index) }));
  }

  const resumenPorItem = items.map((item) => {
    const entregas = entregasPorItem[item.id] ?? [];
    const programado = entregas.reduce((acc, e) => acc + (Number(e.cantidad) || 0), 0);
    const pendiente = Math.round((item.cantidad - programado) * 1000) / 1000;
    const seExcede = programado > item.cantidad;
    // Obligatorio cubrir toda la cantidad (pedido explícito, 2026-12-10) —
    // mismo criterio que al elaborar la OC/OS, ver programa-entregas-step.tsx.
    const faltaProgramar = pendiente > 0;
    const algunaFilaIncompleta = entregas.some((e) => !(Number(e.cantidad) > 0) || !e.fechaTentativa);
    return { item, entregas, programado, pendiente, seExcede, faltaProgramar, algunaFilaIncompleta };
  });
  const puedeGuardar = resumenPorItem.every((r) => !r.seExcede && !r.faltaProgramar && !r.algunaFilaIncompleta);

  function guardar() {
    startTransition(async () => {
      const resultado = await editarPlanEntregaOrdenCompraAction(ordenId, {
        items: items.map((item) => ({
          ordenCompraItemId: item.id,
          cantidad: item.cantidad,
          entregas: (entregasPorItem[item.id] ?? [])
            .filter((e) => Number(e.cantidad) > 0 && e.fechaTentativa)
            .map((e) => ({
              cantidad: Number(e.cantidad),
              fechaTentativa: new Date(e.fechaTentativa) as unknown as Date,
            })),
        })),
      });
      if (resultado?.error) {
        toast.error(resultado.error);
        return;
      }
      toast.success(`Plan de entrega de ${numero} actualizado`);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button variant="outline" onClick={abrir}>
        <CalendarClock className="mr-2 h-4 w-4" />
        Editar plan de entrega
      </Button>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Plan de entrega de {numero}</DialogTitle>
          <DialogDescription>
            Ajusta la cantidad y la fecha tentativa de cada entrega programada. Es obligatorio cubrir toda la
            cantidad de cada línea. Se puede editar aunque la orden ya esté aprobada.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[60vh] space-y-6 overflow-y-auto pr-1">
          {resumenPorItem.map(({ item, entregas, programado, pendiente, seExcede, faltaProgramar, algunaFilaIncompleta }) => (
            <div key={item.id} className="space-y-2 rounded-md border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium">
                    {item.codigo ? `${item.codigo} — ` : ""}
                    {item.descripcion}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    UM: {item.unidadMedida} · Cantidad OC: {item.cantidad.toLocaleString("es-PE")} · Programado:{" "}
                    <span className={cn(seExcede && "font-medium text-destructive")}>
                      {programado.toLocaleString("es-PE")}
                    </span>{" "}
                    · Pendiente:{" "}
                    <span className={cn(faltaProgramar && "font-medium text-destructive")}>
                      {pendiente.toLocaleString("es-PE")}
                    </span>
                  </p>
                  {seExcede && (
                    <p className="text-xs font-medium text-destructive">
                      Lo programado no puede superar la cantidad de la línea.
                    </p>
                  )}
                  {!seExcede && faltaProgramar && (
                    <p className="text-xs font-medium text-destructive">
                      Falta programar toda la cantidad de esta línea para poder guardar.
                    </p>
                  )}
                </div>
                <Button type="button" variant="outline" size="sm" onClick={() => agregarEntrega(item.id)}>
                  <Plus className="mr-2 h-4 w-4" />
                  Agregar entrega
                </Button>
              </div>

              {entregas.length > 0 && (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-32">Cantidad</TableHead>
                      <TableHead className="w-44">Fecha tentativa</TableHead>
                      <TableHead className="w-10" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {entregas.map((entrega, index) => (
                      <TableRow key={index}>
                        <TableCell>
                          <NumberInput
                            value={entrega.cantidad}
                            onChange={(v) => actualizarEntrega(item.id, index, { cantidad: v })}
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="date"
                            value={entrega.fechaTentativa}
                            onChange={(e) => actualizarEntrega(item.id, index, { fechaTentativa: e.target.value })}
                          />
                        </TableCell>
                        <TableCell>
                          <Button type="button" variant="ghost" size="icon" onClick={() => quitarEntrega(item.id, index)}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
              {algunaFilaIncompleta && (
                <p className="text-xs text-muted-foreground">
                  Completa la cantidad y la fecha de cada entrega agregada (o quítala).
                </p>
              )}
            </div>
          ))}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          <Button type="button" disabled={pending || !puedeGuardar} onClick={guardar}>
            {pending ? "Guardando..." : "Guardar plan de entrega"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
