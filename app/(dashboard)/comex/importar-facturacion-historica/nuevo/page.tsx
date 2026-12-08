import { PageHeader } from "@/components/shared/page-header";
import { BotonAnterior } from "@/components/shared/boton-anterior";
import { ImportarFacturacionHistoricaForm } from "./importar-facturacion-historica-form";

export default function NuevaImportacionFacturacionHistoricaPage() {
  return (
    <div>
      <PageHeader
        titulo="Nueva migración histórica"
        descripcion="Sube el Excel de Facturación de exportación (hoja «Facturación»)."
        acciones={<BotonAnterior />}
      />
      <ImportarFacturacionHistoricaForm />
    </div>
  );
}
