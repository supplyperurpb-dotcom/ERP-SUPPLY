"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

// Cursor de "cargando" durante cualquier navegación interna (clic en un
// módulo/submódulo del menú, un botón "Ver", una pestaña con Link, etc.) —
// pedido explícito, 2026-11-28: dar una señal de que sí se registró el
// clic mientras se carga la vista de destino.
//
// El Router de App Router no expone eventos de navegación (a diferencia
// del Pages Router): se detecta el INICIO parcheando history.pushState
// (lo que usa internamente tanto <Link> como router.push), y el FIN con
// el cambio de pathname una vez que la navegación ya montó la pantalla
// nueva. Un timeout de respaldo evita que el cursor quede pegado si una
// navegación no llega a cambiar el pathname (p. ej. solo cambia un
// parámetro de búsqueda, o un enlace al mismo lugar en el que ya se está).
let parcheado = false;
let watchdogId: ReturnType<typeof setTimeout> | undefined;

function activarCursorCarga() {
  document.documentElement.classList.add("navegando");
  clearTimeout(watchdogId);
  watchdogId = setTimeout(() => document.documentElement.classList.remove("navegando"), 4000);
}

export function NavigationCursorIndicator() {
  const pathname = usePathname();

  useEffect(() => {
    if (parcheado) return;
    parcheado = true;

    const pushStateOriginal = window.history.pushState.bind(window.history);
    window.history.pushState = (...args: Parameters<typeof window.history.pushState>) => {
      activarCursorCarga();
      return pushStateOriginal(...args);
    };

    window.addEventListener("popstate", activarCursorCarga);
  }, []);

  useEffect(() => {
    clearTimeout(watchdogId);
    document.documentElement.classList.remove("navegando");
  }, [pathname]);

  return null;
}
