"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Eye, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useConfirm } from "@/components/shared/confirm-dialog-provider";
import {
  agregarSustentoConsumoAction,
  eliminarSustentoConsumoAction,
  crearUrlSubidaSustentoConsumoAction,
} from "@/lib/actions/consumo-almacen-actions";
import { subirArchivoDirecto } from "@/lib/storage-client";

export type SustentoConsumoGuardado = { id: string; numero: number; nombreArchivo: string };

// Sustento(s) adicionales de un consumo YA creado: a diferencia de
// SustentosConsumoField (usado al crear, donde el consumo todavía no
// existe), acá cada archivo se sube y se guarda de inmediato — mismo
// patrón que SustentosOrdenEditarSection en logistica/ordenes-compra.
export function SustentosConsumoEditarSection({
  consumoAlmacenId,
  sustentos,
}: {
  consumoAlmacenId: string;
  sustentos: SustentoConsumoGuardado[];
}) {
  const router = useRouter();
  const [subiendo, setSubiendo] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleArchivo(archivo: File | undefined) {
    if (!archivo) return;
    setSubiendo(true);
    try {
      const preparacion = await crearUrlSubidaSustentoConsumoAction(archivo.name, archivo.size);
      if (preparacion.error || !preparacion.path || !preparacion.token || !preparacion.nombreArchivo) {
        toast.error(preparacion.error ?? "No se pudo subir el archivo");
        return;
      }
      await subirArchivoDirecto(preparacion.path, preparacion.token, archivo);
      const resultado = await agregarSustentoConsumoAction(consumoAlmacenId, preparacion.path, preparacion.nombreArchivo);
      if (resultado?.error) {
        toast.error(resultado.error);
        return;
      }
      toast.success("Sustento añadido");
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo subir el archivo.");
    } finally {
      setSubiendo(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="space-y-3 sm:col-span-2 lg:col-span-3">
      <Label>Sustento{sustentos.length > 1 ? "s" : ""} (opcional)</Label>

      {sustentos.length === 0 && <p className="text-sm text-muted-foreground">Sin sustentos añadidos.</p>}

      <div className="space-y-2">
        {sustentos.map((s) => (
          <SustentoFila key={s.id} sustento={s} />
        ))}
      </div>

      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <Input ref={inputRef} type="file" disabled={subiendo} onChange={(e) => handleArchivo(e.target.files?.[0])} />
          <Button type="button" variant="outline" size="sm" disabled={subiendo} onClick={() => inputRef.current?.click()}>
            <Plus className="mr-2 h-4 w-4" />
            Añadir Sustento
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">{subiendo ? "Subiendo..." : "Cualquier foto o PDF, hasta 50 MB."}</p>
      </div>
    </div>
  );
}

function SustentoFila({ sustento }: { sustento: SustentoConsumoGuardado }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const confirmar = useConfirm();

  async function handleEliminar() {
    if (!(await confirmar(`¿Eliminar el sustento "${sustento.nombreArchivo}"?`))) return;
    startTransition(async () => {
      const resultado = await eliminarSustentoConsumoAction(sustento.id);
      if (resultado?.error) {
        toast.error(resultado.error);
        return;
      }
      toast.success("Sustento eliminado");
      router.refresh();
    });
  }

  return (
    <div className="flex items-center justify-between gap-3 rounded-md border p-3 text-sm">
      <a
        href={`/api/almacenes/consumos/sustento/${sustento.id}`}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 text-primary hover:underline"
      >
        <Eye className="h-3.5 w-3.5 shrink-0" />
        {sustento.numero}. {sustento.nombreArchivo}
      </a>
      <Button variant="ghost" size="icon" disabled={pending} onClick={handleEliminar}>
        <Trash2 className="h-4 w-4 text-destructive" />
      </Button>
    </div>
  );
}
