/** Del lado del navegador: prepara un archivo para subir (máximo 4 MB). */

export const UPLOAD_LIMIT = 4 * 1024 * 1024;
const SAFE = 3.5 * 1024 * 1024;

/**
 * Las fotos estáticas grandes (JPG/PNG) se achican en el navegador.
 * Los GIF y WebP no se tocan, para no perder la animación ni la transparencia.
 */
export async function prepareUpload(file: File, maxSide = 2000): Promise<File> {
  if (file.size <= SAFE) return file;
  const isStatic = file.type === "image/jpeg" || file.type === "image/png";
  if (!isStatic) throw new Error(`"${file.name}" pesa más de 4 MB. Probá con una versión más liviana.`);
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.88));
  if (!blob || blob.size > UPLOAD_LIMIT) throw new Error(`No pude achicar "${file.name}".`);
  return new File([blob], file.name.replace(/\.\w+$/, ".webp"), { type: "image/webp" });
}

/**
 * Nombre sugerido a partir del archivo: "Mono_LINYERA.png" → "Mono LINYERA".
 * Sólo cambia los guiones bajos por espacios; respeta mayúsculas, guiones y el resto.
 */
export function nameFromFile(filename: string) {
  return filename
    .replace(/\.[^.]+$/, "")
    .replace(/_+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
}
