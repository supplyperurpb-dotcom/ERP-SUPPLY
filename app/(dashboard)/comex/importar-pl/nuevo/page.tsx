import { PageHeader } from "@/components/shared/page-header";
import { BotonAnterior } from "@/components/shared/boton-anterior";
import { ImportarPlForm } from "./importar-pl-form";

export default function NuevaImportacionPLPage() {
  return (
    <div>
      <PageHeader
        titulo="Nueva importación de Packing List"
        descripcion="Sube el Excel del embarque, revisa la vista previa y confirma para registrarlo."
        acciones={<BotonAnterior />}
      />
      <ImportarPlForm />
    </div>
  );
}
