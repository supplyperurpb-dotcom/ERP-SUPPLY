"use client";

import { useState, useTransition } from "react";
import { Pencil, Plus, Power, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { ListaValor } from "@prisma/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  crearListaValorAction,
  renombrarListaValorAction,
  toggleActivoListaValorAction,
  eliminarListaValorAction,
} from "@/lib/actions/lista-actions";
import type { TipoListaCodigo } from "@/lib/constants/listas";
import { useConfirm } from "@/components/shared/confirm-dialog-provider";

export function ListaValoresTable({
  tipo,
  valores,
  nombreSingular,
}: {
  tipo: TipoListaCodigo;
  valores: ListaValor[];
  nombreSingular: string;
}) {
  const [isPending, startTransition] = useTransition();
  const confirmar = useConfirm();

  function handleToggle(valor: ListaValor) {
    startTransition(async () => {
      const resultado = await toggleActivoListaValorAction(valor.id);
      if (resultado?.error) {
        toast.error(resultado.error);
        return;
      }
      toast.success(valor.activo ? `"${valor.nombre}" desactivado` : `"${valor.nombre}" activado`);
    });
  }

  async function handleEliminar(valor: ListaValor) {
    if (!(await confirmar(`¿Eliminar "${valor.nombre}"? Esta acción no se puede deshacer.`))) return;
    startTransition(async () => {
      const resultado = await eliminarListaValorAction(valor.id);
      if (resultado?.error) {
        toast.error(resultado.error);
        return;
      }
      toast.success(`"${valor.nombre}" eliminado`);
    });
  }

  // Solo Módulos Costos edita Campo y Módulo como 2 campos separados
  // (pedido explícito, 2026-12-03); los demás tipos de lista siguen con
  // un solo "Nombre", como siempre.
  const esModulosCostos = tipo === "MODULOS_COSTOS";

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base">Valores</CardTitle>
        <ValorFormDialog tipo={tipo} nombreSingular={nombreSingular} />
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              {esModulosCostos ? (
                <>
                  <TableHead>Campo</TableHead>
                  <TableHead>Módulo</TableHead>
                </>
              ) : (
                <TableHead>Nombre</TableHead>
              )}
              <TableHead>Estado</TableHead>
              <TableHead className="text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {valores.length === 0 && (
              <TableRow>
                <TableCell colSpan={esModulosCostos ? 4 : 3} className="text-center text-muted-foreground">
                  Aún no hay valores. Crea el primero.
                </TableCell>
              </TableRow>
            )}
            {valores.map((valor) => (
              <TableRow key={valor.id}>
                {esModulosCostos ? (
                  <>
                    <TableCell className="font-medium">{valor.campo}</TableCell>
                    <TableCell>{valor.modulo || "—"}</TableCell>
                  </>
                ) : (
                  <TableCell className="font-medium">{valor.nombre}</TableCell>
                )}
                <TableCell>
                  <Badge variant={valor.activo ? "success" : "secondary"}>{valor.activo ? "Activo" : "Inactivo"}</Badge>
                </TableCell>
                <TableCell className="flex justify-end gap-1">
                  <ValorFormDialog tipo={tipo} nombreSingular={nombreSingular} valor={valor} />
                  <Button variant="ghost" size="icon" disabled={isPending} onClick={() => handleToggle(valor)}>
                    <Power className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="icon" disabled={isPending} onClick={() => handleEliminar(valor)}>
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function ValorFormDialog({
  tipo,
  nombreSingular,
  valor,
}: {
  tipo: TipoListaCodigo;
  nombreSingular: string;
  valor?: ListaValor;
}) {
  const esModulosCostos = tipo === "MODULOS_COSTOS";
  const [open, setOpen] = useState(false);
  const [nombre, setNombre] = useState(valor?.nombre ?? "");
  const [campo, setCampo] = useState(valor?.campo ?? "");
  const [modulo, setModulo] = useState(valor?.modulo ?? "");
  const [error, setError] = useState<string | undefined>();
  const [isPending, startTransition] = useTransition();
  const esEdicion = !!valor;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(undefined);
    // En Módulos Costos el "nombre" que leen los formularios (Campo) es
    // Campo + Módulo combinados, p. ej. "Achirana M01" o "Packing" solo
    // (sin módulo) — pedido explícito, 2026-12-03.
    const nombreFinal = esModulosCostos ? [campo.trim(), modulo.trim()].filter(Boolean).join(" ") : nombre;
    startTransition(async () => {
      const resultado = esEdicion
        ? await renombrarListaValorAction({ id: valor.id, nombre: nombreFinal, campo, modulo })
        : await crearListaValorAction({ tipo, nombre: nombreFinal, campo, modulo });
      if (resultado?.error) {
        setError(resultado.error);
        return;
      }
      toast.success(esEdicion ? "Valor actualizado" : "Valor creado");
      setOpen(false);
      if (!esEdicion) {
        setNombre("");
        setCampo("");
        setModulo("");
      }
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v) {
          setNombre(valor?.nombre ?? "");
          setCampo(valor?.campo ?? "");
          setModulo(valor?.modulo ?? "");
          setError(undefined);
        }
      }}
    >
      <DialogTrigger asChild>
        {esEdicion ? (
          <Button variant="ghost" size="icon">
            <Pencil className="h-4 w-4" />
          </Button>
        ) : (
          <Button>
            <Plus className="mr-2 h-4 w-4" />
            Nuevo {nombreSingular}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{esEdicion ? `Editar ${nombreSingular}` : `Nuevo ${nombreSingular}`}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {esModulosCostos ? (
            <>
              <div className="space-y-2">
                <Label htmlFor="campo">Campo</Label>
                <Input id="campo" value={campo} onChange={(e) => setCampo(e.target.value)} required autoFocus />
              </div>
              <div className="space-y-2">
                <Label htmlFor="modulo">Módulo</Label>
                <Input id="modulo" value={modulo} onChange={(e) => setModulo(e.target.value)} placeholder="Opcional (ej. Packing no tiene)" />
              </div>
            </>
          ) : (
            <div className="space-y-2">
              <Label htmlFor="nombre">Nombre</Label>
              <Input id="nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} required autoFocus />
            </div>
          )}

          {error && <p className="text-sm font-medium text-destructive">{error}</p>}

          <DialogFooter>
            <Button type="submit" disabled={isPending}>
              {isPending ? "Guardando..." : esEdicion ? "Guardar cambios" : "Crear"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
