"use client";

import { useState } from "react";
import Link from "next/link";
import { Bell, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { NotificacionPendiente } from "@/lib/notificaciones";

const POR_PAGINA = 10;

export function NotificacionesBell({ notificaciones }: { notificaciones: NotificacionPendiente[] }) {
  const hay = notificaciones.length > 0;
  const [pagina, setPagina] = useState(1);
  const totalPaginas = Math.max(1, Math.ceil(notificaciones.length / POR_PAGINA));
  const notificacionesPagina = notificaciones.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);

  return (
    <DropdownMenu
      onOpenChange={(abierto) => {
        // Vuelve a la primera página cada vez que se abre, para no dejar al
        // usuario viendo una página vieja la próxima vez.
        if (abierto) setPagina(1);
      }}
    >
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" title="Notificaciones">
          <Bell className="h-5 w-5" />
          {hay && (
            <span className="absolute right-1.5 top-1.5 flex h-2 w-2 rounded-full bg-destructive" aria-hidden="true" />
          )}
          <span className="sr-only">
            {hay ? `${notificaciones.length} notificaciones pendientes` : "Sin notificaciones pendientes"}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuLabel className="flex items-center justify-between gap-2">
          Notificaciones
          {hay && totalPaginas > 1 && (
            <div className="flex items-center gap-1 font-normal text-muted-foreground">
              <button
                type="button"
                className="rounded p-0.5 hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
                disabled={pagina <= 1}
                onClick={(e) => {
                  e.stopPropagation();
                  setPagina((p) => p - 1);
                }}
                title="Página anterior"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="text-xs tabular-nums">
                {pagina}/{totalPaginas}
              </span>
              <button
                type="button"
                className="rounded p-0.5 hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
                disabled={pagina >= totalPaginas}
                onClick={(e) => {
                  e.stopPropagation();
                  setPagina((p) => p + 1);
                }}
                title="Página siguiente"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {hay ? (
          notificacionesPagina.map((n) => (
            <DropdownMenuItem key={n.id} asChild>
              <Link href={n.href} className="flex flex-col items-start gap-0.5 whitespace-normal py-2">
                <span className="text-sm font-medium leading-tight">{n.titulo}</span>
                <span className="text-xs text-muted-foreground">{n.descripcion}</span>
              </Link>
            </DropdownMenuItem>
          ))
        ) : (
          <p className="px-2 py-4 text-center text-sm text-muted-foreground">No tienes notificaciones pendientes.</p>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
