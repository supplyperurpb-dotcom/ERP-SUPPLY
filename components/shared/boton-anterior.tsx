"use client";

import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

// Vuelve a la página anterior tal cual quedó en el historial del
// navegador (en vez de un href fijo a la lista) — así, si esa lista tenía
// filtros aplicados en la URL, se mantienen sin que este botón necesite
// saber de antemano cuáles son ni a dónde "debería" volver.
export function BotonAnterior() {
  const router = useRouter();
  return (
    <Button variant="outline" size="sm" onClick={() => router.back()}>
      <ArrowLeft className="mr-2 h-4 w-4" />
      Anterior
    </Button>
  );
}
