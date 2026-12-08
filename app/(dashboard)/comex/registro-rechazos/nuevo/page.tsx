import { PageHeader } from "@/components/shared/page-header";
import { BotonAnterior } from "@/components/shared/boton-anterior";
import { RegistroRechazoForm } from "./registro-rechazo-form";

export default function NuevoRegistroRechazoPage() {
  return (
    <div>
      <PageHeader
        titulo="Nueva importación de Rechazo"
        descripcion="Sube la captura del correo (PNG/JPG/WEBP). Se lee por OCR en el navegador, se cruza por LPN con los Packing List ya importados y puedes editar lo que no se haya reconocido antes de confirmar."
        acciones={<BotonAnterior />}
      />
      <RegistroRechazoForm />
    </div>
  );
}
