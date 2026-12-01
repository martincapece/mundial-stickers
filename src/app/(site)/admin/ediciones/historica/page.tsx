import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { stickerOptions } from "@/server/queries";
import { HistoricalForm } from "../historical-form";

export const metadata: Metadata = { title: "Cargar edición anterior" };

export default async function HistoricalPage() {
  const options = await stickerOptions();
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        kicker="Ediciones anteriores"
        title="Cargar con foto"
        subtitle="Para los Mundiales que se jugaron antes de la app: la foto del bracket y el podio. Aparece en la historia y en el Hall of Fame."
      />
      <div className="card p-5">
        <HistoricalForm options={options.map((o) => ({ id: o.id, name: o.name }))} />
      </div>
    </div>
  );
}
