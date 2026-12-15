"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/shared/confirm-dialog-provider";
import { anularSeparacionPalletIndustrialAction } from "@/lib/actions/separacion-pallet-actions";

/** Solo se muestra si el pallet está SEPARADO — mismo criterio que CerrarPalletBoton. */
export function AnularSeparacionBoton({ palletId, estado }: { palletId: string; estado: "ABIERTO" | "CERRADO" | "SEPARADO" }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const confirmar = useConfirm();

  if (estado !== "SEPARADO") {
    return null;
  }

  async function anular() {
    if (
      !(await confirmar(
        "¿Anular esta separación? Se borrarán las tarjas nuevas que resultaron y el pallet volverá a estar disponible. Esta acción no se puede deshacer."
      ))
    ) {
      return;
    }
    startTransition(async () => {
      const resultado = await anularSeparacionPalletIndustrialAction(palletId);
      if (resultado?.error) {
        toast.error(resultado.error);
        return;
      }
      toast.success("Separación anulada");
      router.refresh();
    });
  }

  return (
    <Button variant="destructive" size="sm" onClick={anular} disabled={isPending}>
      <Undo2 className="mr-2 h-4 w-4" />
      {isPending ? "Anulando..." : "Anular Separación"}
    </Button>
  );
}
