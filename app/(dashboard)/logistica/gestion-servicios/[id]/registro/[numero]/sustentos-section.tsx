"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Eye, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useConfirm } from "@/components/shared/confirm-dialog-provider";
import {
  agregarSustentoRegistroAvanceAction,
  eliminarSustentoRegistroAvanceAction,
  crearUrlSubidaSustentoAction,
} from "@/lib/actions/servicio-gestionado-actions";
import { subirArchivoDirecto } from "@/lib/storage-client";

export type SustentoGuardado = { id: string; numero: number; descripcion: string; nombreArchivo: string };

// "Sustento" (PDF/Word/Excel/foto) del registro — "Añadir sustento" crea
// un slot local sin guardar todavía ("Sustento Nro N", correlativo); se
// persiste recién al subir su archivo (descripción + archivo juntos, ver
// agregarSustentoRegistroAvanceAction). Al eliminar uno, los siguientes
// se renumeran en el servidor (ver eliminarSustentoRegistroAvanceAction).
export function SustentosSection({
  registroAvanceId,
  sustentos,
  soloLectura,
}: {
  registroAvanceId: string;
  sustentos: SustentoGuardado[];
  soloLectura: boolean;
}) {
  const [borradores, setBorradores] = useState<{ clave: string; descripcion: string }[]>([]);
  const router = useRouter();

  function agregarBorrador() {
    setBorradores((actual) => [...actual, { clave: crypto.randomUUID(), descripcion: "" }]);
  }

  function quitarBorrador(clave: string) {
    setBorradores((actual) => actual.filter((b) => b.clave !== clave));
  }

  function actualizarDescripcion(clave: string, descripcion: string) {
    setBorradores((actual) => actual.map((b) => (b.clave === clave ? { ...b, descripcion } : b)));
  }

  return (
    <div className="mt-6 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Sustento</h2>
        {!soloLectura && (
          <Button type="button" variant="outline" size="sm" onClick={agregarBorrador}>
            <Plus className="mr-2 h-4 w-4" />
            Añadir sustento
          </Button>
        )}
      </div>

      {sustentos.length === 0 && borradores.length === 0 && (
        <p className="text-sm text-muted-foreground">Sin sustentos añadidos.</p>
      )}

      <div className="space-y-2">
        {sustentos.map((s) => (
          <div key={s.id} className="flex items-center justify-between gap-3 rounded-md border p-3 text-sm">
            <div>
              <p className="font-medium">Sustento Nro {s.numero}</p>
              <p className="text-muted-foreground">{s.descripcion}</p>
              <a
                href={`/api/gestion-servicios/sustento/${s.id}/archivo`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-primary hover:underline"
                title="Ver archivo"
              >
                <Eye className="h-3.5 w-3.5 shrink-0" />
                {s.nombreArchivo}
              </a>
            </div>
            {!soloLectura && <EliminarSustentoBoton sustentoId={s.id} />}
          </div>
        ))}
        {borradores.map((b, i) => (
          <SustentoBorrador
            key={b.clave}
            numero={sustentos.length + i + 1}
            registroAvanceId={registroAvanceId}
            descripcion={b.descripcion}
            onDescripcionChange={(d) => actualizarDescripcion(b.clave, d)}
            onGuardado={() => {
              quitarBorrador(b.clave);
              router.refresh();
            }}
            onCancelar={() => quitarBorrador(b.clave)}
          />
        ))}
      </div>
    </div>
  );
}

function SustentoBorrador({
  numero,
  registroAvanceId,
  descripcion,
  onDescripcionChange,
  onGuardado,
  onCancelar,
}: {
  numero: number;
  registroAvanceId: string;
  descripcion: string;
  onDescripcionChange: (valor: string) => void;
  onGuardado: () => void;
  onCancelar: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const inputArchivoRef = useRef<HTMLInputElement>(null);

  // Pedido explícito: no hay botón "Subir archivo" — elegir el archivo en
  // el selector ya sube y guarda el sustento (descripción + archivo
  // juntos, ver agregarSustentoRegistroAvanceAction). La descripción es
  // opcional — pedido explícito: no debe bloquear la subida del archivo.
  function handleArchivoElegido(archivo: File | undefined) {
    if (!archivo) return;
    startTransition(async () => {
      try {
        const preparacion = await crearUrlSubidaSustentoAction(archivo.name, archivo.type, archivo.size);
        if (preparacion.error || !preparacion.path || !preparacion.token || !preparacion.nombreArchivo) {
          toast.error(preparacion.error ?? "No se pudo subir el archivo");
          return;
        }
        await subirArchivoDirecto(preparacion.path, preparacion.token, archivo);
        const resultado = await agregarSustentoRegistroAvanceAction(
          registroAvanceId,
          descripcion,
          preparacion.path,
          preparacion.nombreArchivo
        );
        if (resultado?.error) {
          toast.error(resultado.error);
          return;
        }
        toast.success("Sustento añadido");
        onGuardado();
      } catch (e) {
        // Pedido explícito (bug reportado, 2026-12-01): sin este catch, un
        // error no controlado (red caída, archivo que supera el límite de
        // Server Actions de Next, etc.) dejaba el botón deshabilitado
        // ("pending") sin avisar nada.
        toast.error(e instanceof Error ? e.message : "No se pudo subir el archivo.");
      } finally {
        if (inputArchivoRef.current) inputArchivoRef.current.value = "";
      }
    });
  }

  return (
    <div className="space-y-2 rounded-md border p-3">
      <p className="text-sm font-medium">Sustento Nro {numero}</p>
      <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto] sm:items-center">
        <Input
          placeholder="Descripción"
          value={descripcion}
          onChange={(e) => onDescripcionChange(e.target.value)}
          disabled={pending}
        />
        <Input
          ref={inputArchivoRef}
          type="file"
          accept=".pdf,.doc,.docx,.xls,.xlsx,image/*"
          disabled={pending}
          onChange={(e) => handleArchivoElegido(e.target.files?.[0])}
          className="sm:w-56"
        />
        <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={onCancelar}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}

function EliminarSustentoBoton({ sustentoId }: { sustentoId: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const confirmar = useConfirm();

  async function handleClick() {
    if (!(await confirmar("¿Eliminar este sustento?"))) return;
    startTransition(async () => {
      const resultado = await eliminarSustentoRegistroAvanceAction(sustentoId);
      if (resultado?.error) {
        toast.error(resultado.error);
        return;
      }
      toast.success("Sustento eliminado");
      router.refresh();
    });
  }

  return (
    <Button variant="ghost" size="icon" disabled={pending} onClick={handleClick}>
      <Trash2 className="h-4 w-4 text-destructive" />
    </Button>
  );
}
