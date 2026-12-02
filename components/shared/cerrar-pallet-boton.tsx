"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/shared/confirm-dialog-provider";
import type { PalletActionState } from "@/lib/actions/pallet-actions";

/** Botón de cierre manual, usado en Tarjas y Tarjas Industrial (ver lib/actions/pallet-actions.ts). */
export function CerrarPalletBoton({
  palletId,
  estado,
  accion,
}: {
  palletId: string;
  estado: "ABIERTO" | "CERRADO" | "SEPARADO";
  accion: (palletId: string) => Promise<PalletActionState>;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const confirmar = useConfirm();

  // Un pallet CERRADO ya no acepta bandejas; uno SEPARADO (ver "Separar
  // tarja") tampoco, y quedó congelado como histórico — en ningún caso se
  // vuelve a mostrar el botón.
  if (estado !== "ABIERTO") {
    return null;
  }

  async function cerrar() {
    if (!(await confirmar("¿Cerrar este pallet? Ya no se le podrán asignar más bandejas."))) return;
    startTransition(async () => {
      const resultado = await accion(palletId);
      if (resultado?.error) {
        toast.error(resultado.error);
        return;
      }
      toast.success("Pallet cerrado");
      router.refresh();
    });
  }

  return (
    <Button variant="outline" size="sm" onClick={cerrar} disabled={isPending}>
      <Lock className="mr-2 h-4 w-4" />
      {isPending ? "Cerrando..." : "Cerrar pallet"}
    </Button>
  );
}
