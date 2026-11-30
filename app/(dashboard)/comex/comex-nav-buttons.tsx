"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, LayoutDashboard, Ship, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";

const ITEMS = [
  { href: "/comex/dashboard-exportaciones", label: "General", icon: BarChart3 },
  { href: "/comex/resumen", label: "Resumen", icon: LayoutDashboard },
  { href: "/comex/embarques", label: "Embarques", icon: Ship },
  { href: "/comex/liquidaciones", label: "Liquidaciones", icon: Receipt },
] as const;

// Navegación compartida por los 4 dashboards de COMEX (pedido explícito,
// 2026-11-30): siempre se muestran los 4 botones, en cada hoja — el de la
// hoja actual queda marcado (variant="secondary", sombreado) en vez de
// outline. Un solo componente para no repetir esta lista 4 veces.
export function ComexNavButtons() {
  const pathname = usePathname();

  return (
    <div className="flex flex-wrap gap-2">
      {ITEMS.map((item) => {
        const activo = pathname === item.href;
        const Icono = item.icon;
        return (
          <Button key={item.href} variant={activo ? "secondary" : "outline"} className={activo ? "font-semibold" : undefined} asChild>
            <Link href={item.href}>
              <Icono className="mr-2 h-4 w-4" />
              {item.label}
            </Link>
          </Button>
        );
      })}
    </div>
  );
}
