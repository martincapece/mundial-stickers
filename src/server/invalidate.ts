import "server-only";
import { revalidatePath, updateTag } from "next/cache";
import { DATA_TAG, PEOPLE_TAG } from "./cached";

/**
 * Se llama desde cada Server Action que cambia datos: vence la caché al instante
 * (el siguiente pedido espera los datos frescos) y refresca las páginas.
 */
export function invalidateAll() {
  updateTag(DATA_TAG);
  updateTag(PEOPLE_TAG);
  revalidatePath("/", "layout");
}
