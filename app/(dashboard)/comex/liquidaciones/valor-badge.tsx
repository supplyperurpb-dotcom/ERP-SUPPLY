import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";

// Recuadro de color sólido + texto blanco (ver badge-colores.ts) — mismo
// estilo que el mockup aprobado para Mercado/Etiqueta.
export function ValorBadge({ color, children }: { color: string; children: ReactNode }) {
  return (
    <Badge variant="outline" className="border-transparent font-semibold text-white" style={{ backgroundColor: color }}>
      {children}
    </Badge>
  );
}
