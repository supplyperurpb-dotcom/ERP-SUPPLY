"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search, Pencil } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ROL_LABELS, type RolNombre } from "@/lib/auth/constants";

export type FilaUsuario = {
  id: string;
  nombres: string;
  apellidos: string;
  dni: string | null;
  cargo: string | null;
  email: string;
  roles: RolNombre[];
  areaNombre: string | null;
  activo: boolean;
};

// Mismo patrón de búsqueda por coincidencia que SkuTable (app/(dashboard)/
// logistica/sku/sku-table.tsx): filtra en el cliente, sin pedido al
// servidor -- la lista de usuarios no es grande.
export function UsuariosTable({ filas }: { filas: FilaUsuario[] }) {
  const [busqueda, setBusqueda] = useState("");

  const filasFiltradas = useMemo(() => {
    const termino = busqueda.trim().toLowerCase();
    if (!termino) return filas;
    return filas.filter(
      (f) => `${f.nombres} ${f.apellidos}`.toLowerCase().includes(termino) || (f.dni ?? "").toLowerCase().includes(termino)
    );
  }, [filas, busqueda]);

  return (
    <div className="space-y-3">
      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Buscar por nombre o DNI..."
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          className="pl-8"
        />
      </div>

      {filasFiltradas.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          No se encontró ningún usuario que coincida con &quot;{busqueda}&quot;.
        </p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nombre</TableHead>
              <TableHead>DNI</TableHead>
              <TableHead>Cargo</TableHead>
              <TableHead>Correo</TableHead>
              <TableHead>Rol</TableHead>
              <TableHead>Área que aprueba</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead className="text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filasFiltradas.map((f) => (
              <TableRow key={f.id}>
                <TableCell className="font-medium">
                  {f.nombres} {f.apellidos}
                </TableCell>
                <TableCell>
                  {f.dni ?? (
                    <Badge variant="destructive" className="font-normal">
                      Falta asignar
                    </Badge>
                  )}
                </TableCell>
                <TableCell>{f.cargo ?? "—"}</TableCell>
                <TableCell>{f.email}</TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-1">
                    {f.roles.length === 0 ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      f.roles.map((r) => (
                        <Badge key={r} variant="secondary">
                          {ROL_LABELS[r] ?? r}
                        </Badge>
                      ))
                    )}
                  </div>
                </TableCell>
                <TableCell>{f.areaNombre ?? "—"}</TableCell>
                <TableCell>
                  <Badge variant={f.activo ? "success" : "destructive"}>{f.activo ? "Activo" : "Inactivo"}</Badge>
                </TableCell>
                <TableCell className="text-right">
                  <Button variant="ghost" size="icon" asChild>
                    <Link href={`/usuarios/${f.id}/editar`}>
                      <Pencil className="h-4 w-4" />
                    </Link>
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
