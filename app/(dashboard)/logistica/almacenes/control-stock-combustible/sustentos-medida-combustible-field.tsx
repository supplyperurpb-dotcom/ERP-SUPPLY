"use client";

import { useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { crearUrlSubidaSustentoMedidaCombustibleAction } from "@/lib/actions/medida-combustible-actions";
import { subirArchivoDirecto } from "@/lib/storage-client";

export type SustentoMedidaCombustible = { archivo: string; nombreArchivo: string };

type Slot = { clave: string; archivo: string; nombreArchivo: string; subiendo: boolean };

function slotVacio(): Slot {
  return { clave: crypto.randomUUID(), archivo: "", nombreArchivo: "", subiendo: false };
}

// Fotos de sustento de una Medida Combustible — a diferencia del sustento
// de Consumo de Almacén (que parte vacío), acá arranca con un slot ya
// visible (pedido explícito, 2026-12-10: "un campo que diga Sustento"),
// más el botón "Agregar Sustento" para sumar más. Cada slot abre
// directo la cámara en el teléfono (capture="environment"), igual que la
// foto de evidencia del Consumo de Almacén.
export function SustentosMedidaCombustibleField({
  value,
  onChange,
}: {
  value: SustentoMedidaCombustible[];
  onChange: (value: SustentoMedidaCombustible[]) => void;
}) {
  const [slots, setSlots] = useState<Slot[]>([slotVacio()]);

  function emitir(nuevosSlots: Slot[]) {
    setSlots(nuevosSlots);
    onChange(nuevosSlots.filter((s) => s.archivo).map((s) => ({ archivo: s.archivo, nombreArchivo: s.nombreArchivo })));
  }

  function agregarSlot() {
    emitir([...slots, slotVacio()]);
  }

  function quitarSlot(clave: string) {
    // Nunca se queda en cero slots: si se quita el único, se reemplaza por
    // uno vacío en vez de desaparecer el campo "Sustento".
    const restantes = slots.filter((s) => s.clave !== clave);
    emitir(restantes.length > 0 ? restantes : [slotVacio()]);
  }

  async function handleArchivo(clave: string, archivo: File | undefined) {
    if (!archivo) return;
    emitir(slots.map((s) => (s.clave === clave ? { ...s, archivo: "", nombreArchivo: "", subiendo: true } : s)));
    try {
      const preparacion = await crearUrlSubidaSustentoMedidaCombustibleAction(archivo.name, archivo.size);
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
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label>Sustento</Label>
        <Button type="button" variant="outline" size="sm" onClick={agregarSlot} disabled={haySubiendo}>
          <Plus className="mr-2 h-4 w-4" />
          Agregar Sustento
        </Button>
      </div>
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
        <Input
          ref={inputRef}
          type="file"
          accept="image/*"
          capture="environment"
          disabled={slot.subiendo}
          onChange={(e) => onArchivo(e.target.files?.[0])}
        />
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
