import { IMAGE_MAX_DIMENSION } from "@/lib/catalog";

/**
 * Browser-side conversion before upload: every image is resized to at most
 * IMAGE_MAX_DIMENSION px and encoded as WebP.
 *
 * The server re-encodes with the Cloudflare Images binding (lib/storage.ts) at
 * IMAGE_WEBP_QUALITY. So the browser encodes at a higher quality (UPLOAD_QUALITY)
 * and the final compression happens only once, on the server, which avoids
 * compressing twice (blurry, blocky images). If the server can't re-encode
 * (Images binding unavailable), it stores this WebP as-is.
 *
 * Falls back to the original file if the browser can't decode it or can't
 * encode WebP (older Safari); the server then converts it.
 */
const UPLOAD_QUALITY = 0.92;

async function encodeWebP(file: File, maxDim: number, quality: number): Promise<File | null> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high"; // sharper downscaling than the default
    ctx.drawImage(bitmap, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", quality));
    // Browsers that can't encode WebP silently return PNG.
    if (!blob || blob.type !== "image/webp") return null;
    const name = file.name.replace(/\.[^.]+$/, "") + ".webp";
    return new File([blob], name, { type: "image/webp", lastModified: Date.now() });
  } finally {
    bitmap.close();
  }
}

export async function downscaleImage(
  file: File,
  maxDim = IMAGE_MAX_DIMENSION,
  quality = UPLOAD_QUALITY,
): Promise<File> {
  if (typeof window === "undefined" || !file.type.startsWith("image/")) return file;
  try {
    return (await encodeWebP(file, maxDim, quality)) ?? file;
  } catch {
    return file;
  }
}

/** Replaces every File under `field` in the FormData with a resized WebP copy. */
export async function downscaleFormImages(form: FormData, field: string): Promise<void> {
  const files = form.getAll(field).filter((v): v is File => v instanceof File && v.size > 0);
  if (files.length === 0) return;
  const scaled = await Promise.all(files.map((f) => downscaleImage(f)));
  form.delete(field);
  for (const f of scaled) form.append(field, f);
}
