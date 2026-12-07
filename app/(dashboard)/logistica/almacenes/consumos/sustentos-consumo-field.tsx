"use client";

import { useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { crearUrlSubidaSustentoConsumoAction } from "@/lib/actions/consumo-almacen-actions";
import { subirArchivoDirecto } from "@/lib/storage-client";

export type SustentoConsumo = { archivo: string; nombreArchivo: string };

type Slot = { clave: string; archivo: string; nombreArchivo: string; subiendo: boolean };

// Sustentos adicionales de un consumo en creación: a diferencia de la foto
// de evidencia (única, obligatoria, se incrusta en el PDF del consumo),
// este campo es opcional y admite cuantos archivos se quiera (foto, PDF,
// cualquier formato) — mismo patrón "Añadir sustento" que
// SustentosOrdenField en logistica/ordenes-compra.
export function SustentosConsumoField({
  value,
  onChange,
}: {
  value: SustentoConsumo[];
  onChange: (value: SustentoConsumo[]) => void;
}) {
  const [slots, setSlots] = useState<Slot[]>([]);

  function emitir(nuevosSlots: Slot[]) {
    setSlots(nuevosSlots);
    onChange(nuevosSlots.filter((s) => s.archivo).map((s) => ({ archivo: s.archivo, nombreArchivo: s.nombreArchivo })));
  }

  function agregarSlot() {
    emitir([...slots, { clave: crypto.randomUUID(), archivo: "", nombreArchivo: "", subiendo: false }]);
  }

  function quitarSlot(clave: string) {
    emitir(slots.filter((s) => s.clave !== clave));
  }

  async function handleArchivo(clave: string, archivo: File | undefined) {
    if (!archivo) return;
    emitir(slots.map((s) => (s.clave === clave ? { ...s, archivo: "", nombreArchivo: "", subiendo: true } : s)));
    try {
      const preparacion = await crearUrlSubidaSustentoConsumoAction(archivo.name, archivo.size);
      if (preparacion.error || !preparacion.path || !preparacion.token || !preparacion.nombreArchivo) {
        toast.error(preparacion.error ?? "No se pudo subir el archivo");
        emitir(slots.map((s) => (s.clave === clave ? { ...s, subiendo: false } : s)));
        return;
      }
      await subirArchivoDirecto(preparacion.path, preparacion.token, archivo);
      emitir(
        slots.map((s) =>
          s.clave === clave ? { ...s, archivo: preparacion.path!, nombreArchivo: preparacion.nombreArchivo!, subiendo: false } : s
        )
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo subir el archivo.");
      emitir(slots.map((s) => (s.clave === clave ? { ...s, subiendo: false } : s)));
    }
  }

  const haySubiendo = slots.some((s) => s.subiendo);

  return (
    <div className="space-y-2 sm:col-span-2 lg:col-span-3">
      <div className="flex items-center justify-between">
        <Label>Sustento (opcional)</Label>
        <Button type="button" variant="outline" size="sm" onClick={agregarSlot} disabled={haySubiendo}>
          <Plus className="mr-2 h-4 w-4" />
          Añadir Sustento
        </Button>
      </div>
      {slots.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Adjunta cuantas fotos o PDF quieras además de la foto de evidencia de arriba.
        </p>
      ) : (
        <div className="space-y-2">
          {slots.map((slot, i) => (
            <SlotSustento
              key={slot.clave}
              numero={i + 1}
              slot={slot}
              onArchivo={(archivo) => handleArchivo(slot.clave, archivo)}
              onQuitar={() => quitarSlot(slot.clave)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function SlotSustento({
  numero,
  slot,
  onArchivo,
  onQuitar,
}: {
  numero: number;
  slot: Slot;
  onArchivo: (archivo: File | undefined) => void;
  onQuitar: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 space-y-1">
        <Input ref={inputRef} type="file" disabled={slot.subiendo} onChange={(e) => onArchivo(e.target.files?.[0])} />
        <p className="text-xs text-muted-foreground">
          {slot.subiendo ? "Subiendo..." : slot.nombreArchivo ? `Adjunto: ${slot.nombreArchivo}` : `Sustento ${numero}`}
        </p>
      </div>
      <Button type="button" variant="ghost" size="icon" onClick={onQuitar} disabled={slot.subiendo} title="Quitar">
        <Trash2 className="h-4 w-4 text-destructive" />
      </Button>
    </div>
  );
}
