"use client";

import { useEffect, useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { fechaLocalHoy, horaLocalAhora } from "@/lib/utils";
import { crearMedidaCombustibleAction, type MedidaCombustibleActionState } from "@/lib/actions/medida-combustible-actions";
import { TIPOS_COMBUSTIBLE } from "@/lib/validations/medida-combustible";

type AlmacenOpcion = { id: string; codigo: string; nombre: string };

export function AgregarMedidaDialog({ almacenes }: { almacenes: AlmacenOpcion[] }) {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useFormState<MedidaCombustibleActionState, FormData>(crearMedidaCombustibleAction, undefined);

  useEffect(() => {
    if (state?.success) {
      toast.success("Medida registrada");
      setOpen(false);
    }
  }, [state]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button onClick={() => setOpen(true)}>
        <Plus className="mr-2 h-4 w-4" />
        Agregar Medida
      </Button>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Medida Combustible</DialogTitle>
        </DialogHeader>

        <form action={formAction} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="almacenId">Almacén de combustible</Label>
            <Select name="almacenId" required>
              <SelectTrigger id="almacenId">
                <SelectValue placeholder="Selecciona..." />
              </SelectTrigger>
              <SelectContent>
                {almacenes.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.codigo} — {a.nombre}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="tipoCombustible">Tipo de combustible</Label>
            <Select name="tipoCombustible" required>
              <SelectTrigger id="tipoCombustible">
                <SelectValue placeholder="Selecciona..." />
              </SelectTrigger>
              <SelectContent>
                {TIPOS_COMBUSTIBLE.map((t) => (
                  <SelectItem key={t.valor} value={t.valor}>
                    {t.nombre}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="fechaRegistro">Fecha de registro</Label>
              <Input id="fechaRegistro" disabled value={fechaLocalHoy()} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="horaRegistro">Hora</Label>
              <Input id="horaRegistro" disabled value={horaLocalAhora()} />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="fechaContabilizacion">Fecha de contabilización</Label>
            <Input
              id="fechaContabilizacion"
              name="fechaContabilizacion"
              type="date"
              defaultValue={fechaLocalHoy()}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="medidaCm">Medida (cm)</Label>
            <Input id="medidaCm" name="medidaCm" type="number" step="0.01" min="0" required />
          </div>

          {state?.error && <p className="text-sm font-medium text-destructive">{state.error}</p>}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <SubmitButton />
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending}>
      {pending ? "Guardando..." : "Guardar"}
    </Button>
  );
}
