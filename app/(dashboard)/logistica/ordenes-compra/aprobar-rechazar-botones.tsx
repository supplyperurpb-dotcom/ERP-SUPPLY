"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, X, Ban, Undo2, Lock, LockOpen, Send, ArrowLeft, Bell } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useConfirm, usePrompt } from "@/components/shared/confirm-dialog-provider";
import {
  firmarOrdenCompraAction,
  anularOrdenCompraAction,
  anularFirmaOrdenCompraAction,
  cerrarPosicionOrdenCompraItemAction,
  reabrirPosicionOrdenCompraItemAction,
  enviarAprobacionOrdenCompraAction,
  solicitarAnulacionOrdenCompraAction,
} from "@/lib/actions/orden-compra-actions";

// Vuelve a la pantalla anterior (lista de OC/OS u otra), con lo que esa
// pantalla tenía: filtros, búsqueda, página — pedido explícito, 2026-12-02:
// a diferencia de un Link a una ruta fija, history.back() regresa a la URL
// exacta de donde se vino (p. ej. la lista ya filtrada por Comprador y
// Estatus), y la lista persiste sus propios filtros en sessionStorage (ver
// ordenes-compra-table.tsx) para que sigan ahí aunque la revalidación de la
// firma recién dada fuerce que esa pantalla se vuelva a montar.
export function AnteriorBoton() {
  const router = useRouter();
  return (
    <Button variant="outline" onClick={() => router.back()}>
      <ArrowLeft className="mr-2 h-4 w-4" />
      Anterior
    </Button>
  );
}

// Saca la orden de "borrador invisible" y crea sus firmas — recién ahí
// la ven los aprobadores (ver enviarAprobacionOrdenCompraAction). Solo
// aparece en el detalle mientras la orden es BORRADOR y todavía no tiene
// ninguna firma (una orden nunca enviada, no una que volvió a BORRADOR
// por deshacerse una firma).
export function EnviarAprobacionBoton({ id, numero }: { id: string; numero: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const confirmar = useConfirm();

  async function handleEnviar() {
    if (!(await confirmar(`¿Enviar ${numero} a aprobación? Dejará de poder editarse y los aprobadores empezarán a verla.`)))
      return;
    startTransition(async () => {
      const resultado = await enviarAprobacionOrdenCompraAction(id);
      if (resultado?.error) {
        toast.error(resultado.error);
        return;
      }
      toast.success(`${numero} enviada a aprobación`);
      router.refresh();
    });
  }

  return (
    <Button disabled={pending} onClick={handleEnviar}>
      <Send className="mr-2 h-4 w-4" />
      Enviar a Aprobación
    </Button>
  );
}

// Firma el rol de aprobación pendiente del usuario actual en esta OC/OS
// (ver firmarOrdenCompraAction: cada orden puede necesitar varias firmas
// según su monto, y esta orden solo queda APROBADA cuando todas lo están).
export function FirmarOrdenBotones({ id, numero, rolLabel }: { id: string; numero: string; rolLabel: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const confirmar = useConfirm();
  const pedir = usePrompt();

  async function handleAprobar() {
    if (!(await confirmar(`¿Aprobar ${numero} como ${rolLabel}?`))) return;
    startTransition(async () => {
      const resultado = await firmarOrdenCompraAction(id, "APROBADO");
      if (resultado?.error) {
        toast.error(resultado.error);
        return;
      }
      toast.success(`Firma registrada en ${numero}`);
      router.refresh();
    });
  }

  async function handleRechazar() {
    const comentario = await pedir(`Motivo del rechazo de ${numero} (opcional):`);
    if (comentario === null) return;
    startTransition(async () => {
      const resultado = await firmarOrdenCompraAction(id, "RECHAZADO", comentario);
      if (resultado?.error) {
        toast.error(resultado.error);
        return;
      }
      toast.success(`${numero} rechazada`);
      router.refresh();
    });
  }

  return (
    <div className="flex gap-1">
      <Button variant="outline" size="sm" disabled={pending} onClick={handleAprobar} className="text-green-700 hover:text-green-800">
        <Check className="mr-1 h-4 w-4" />
        Aprobar
      </Button>
      <Button variant="outline" size="sm" disabled={pending} onClick={handleRechazar} className="text-destructive hover:text-destructive">
        <X className="mr-1 h-4 w-4" />
        Rechazar
      </Button>
    </div>
  );
}

// Deshace la propia firma ya resuelta — aprobada o rechazada (pedido
// explícito, 2026-12-15, simétrico al caso de aprobación) — para poder
// volver a editar la orden o, en el caso de un rechazo, darle otra
// oportunidad a que se vuelva a evaluar. Solo aparece en el detalle junto
// a una firma en APROBADO o RECHAZADO que le pertenece a quien la ve (ver
// anularFirmaOrdenCompraAction).
export function AnularFirmaBoton({
  id,
  firmaId,
  numero,
  rolLabel,
  estadoFirma,
}: {
  id: string;
  firmaId: string;
  numero: string;
  rolLabel: string;
  estadoFirma: "APROBADO" | "RECHAZADO";
}) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const confirmar = useConfirm();
  const pedir = usePrompt();
  const esRechazo = estadoFirma === "RECHAZADO";
  const accion = esRechazo ? "rechazo" : "aprobación";

  async function handleAnularFirma() {
    const comentario = await pedir(`Motivo para anular tu ${accion} (${rolLabel}) de ${numero} (opcional):`);
    if (comentario === null) return;
    if (!(await confirmar(`¿Anular tu ${accion} (${rolLabel}) de ${numero}?`))) return;
    startTransition(async () => {
      const resultado = await anularFirmaOrdenCompraAction(id, firmaId, comentario);
      if (resultado?.error) {
        toast.error(resultado.error);
        return;
      }
      toast.success(`${esRechazo ? "Rechazo anulado" : "Aprobación anulada"} en ${numero}`);
      router.refresh();
    });
  }

  return (
    <Button variant="ghost" size="sm" disabled={pending} onClick={handleAnularFirma} className="text-destructive hover:text-destructive">
      <Undo2 className="mr-1 h-4 w-4" />
      {esRechazo ? "Anular Rechazo" : "Anular Aprobación"}
    </Button>
  );
}

// Para Compradores y el Gerente de Supply Chain, solo si la orden no está
// ya aprobada (la acción en el servidor vuelve a verificar ambas cosas).
// Nunca borra el registro: solo lo bloquea, pasando a ANULADO, y sus
// cantidades jaladas vuelven a quedar pendientes en sus solicitudes de
// origen.
export function AnularOrdenBoton({
  id,
  numero,
  redirectTo,
}: {
  id: string;
  numero: string;
  /** Solo se usa en la página de detalle, para volver al listado tras anular. */
  redirectTo?: string;
}) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const confirmar = useConfirm();
  const pedir = usePrompt();

  async function handleAnular() {
    const comentario = await pedir(`Motivo de la anulación de ${numero} (opcional):`);
    if (comentario === null) return;
    if (!(await confirmar(`¿Anular ${numero}?`))) return;
    startTransition(async () => {
      const resultado = await anularOrdenCompraAction(id, comentario);
      if (resultado?.error) {
        toast.error(resultado.error);
        return;
      }
      toast.success(`${numero} anulada`);
      if (redirectTo) {
        router.push(redirectTo);
      } else {
        router.refresh();
      }
    });
  }

  return (
    <Button variant="outline" size="sm" disabled={pending} onClick={handleAnular} className="text-destructive hover:text-destructive">
      <Ban className="mr-1 h-4 w-4" />
      Anular
    </Button>
  );
}

// Pide que se le avise al aprobador que corresponda (en orden de rango,
// ver rolQueDebeDeshacerAnulacion) que deshaga su firma, para poder
// anular una orden que ya no es editable/anulable directo (APROBADA, o
// PENDIENTE con alguna firma resuelta sin deshacer) — ver
// solicitarAnulacionOrdenCompraAction. Solo aparece mientras no haya ya
// una solicitud activa (ver puedeSolicitarAnulacion).
export function SolicitarAnulacionBoton({ id, numero }: { id: string; numero: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const pedir = usePrompt();

  async function handleSolicitar() {
    const motivo = await pedir(`Motivo de la anulación de ${numero} (se lo verá el aprobador correspondiente):`);
    if (motivo === null) return;
    if (!motivo.trim()) {
      toast.error("Debes indicar el motivo de la anulación.");
      return;
    }
    startTransition(async () => {
      const resultado = await solicitarAnulacionOrdenCompraAction(id, motivo.trim());
      if (resultado?.error) {
        toast.error(resultado.error);
        return;
      }
      toast.success(`Anulación de ${numero} solicitada`);
      router.refresh();
    });
  }

  return (
    <Button variant="outline" size="sm" disabled={pending} onClick={handleSolicitar}>
      <Bell className="mr-1 h-4 w-4" />
      Solicitar Anulación
    </Button>
  );
}

// Cierra una línea puntual de la orden que ya no va a recibirse (no
// llegará, o ya no se quiere) — deja de contar como pendiente en el
// buscador de "Nuevo ingreso" a almacén, sin tocar el resto de la orden
// (ver cerrarPosicionOrdenCompraItemAction).
export function CerrarPosicionBoton({ itemId, codigo }: { itemId: string; codigo: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const confirmar = useConfirm();
  const pedir = usePrompt();

  async function handleCerrar() {
    const motivo = await pedir(`Motivo del cierre de ${codigo} (opcional):`);
    if (motivo === null) return;
    if (!(await confirmar(`¿Cerrar la posición de ${codigo}? Dejará de aparecer como pendiente de recibir.`))) return;
    startTransition(async () => {
      const resultado = await cerrarPosicionOrdenCompraItemAction(itemId, motivo);
      if (resultado?.error) {
        toast.error(resultado.error);
        return;
      }
      toast.success(`Posición de ${codigo} cerrada`);
      router.refresh();
    });
  }

  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      onClick={handleCerrar}
      className="text-destructive hover:text-destructive"
    >
      <Lock className="mr-1 h-4 w-4" />
      Cerrar posición
    </Button>
  );
}

// Reversa de CerrarPosicionBoton.
export function ReabrirPosicionBoton({ itemId, codigo }: { itemId: string; codigo: string }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const confirmar = useConfirm();

  async function handleReabrir() {
    if (!(await confirmar(`¿Reabrir la posición de ${codigo}? Volverá a contar como pendiente de recibir.`))) return;
    startTransition(async () => {
      const resultado = await reabrirPosicionOrdenCompraItemAction(itemId);
      if (resultado?.error) {
        toast.error(resultado.error);
        return;
      }
      toast.success(`Posición de ${codigo} reabierta`);
      router.refresh();
    });
  }

  return (
    <Button variant="ghost" size="sm" disabled={pending} onClick={handleReabrir}>
      <LockOpen className="mr-1 h-4 w-4" />
      Reabrir
    </Button>
  );
}
