/** Client-side photo compression so meal images stay small in IndexedDB. */

const MAX_SIDE = 900;
const QUALITY = 0.75;

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

/** Long side at most 900px; WebP when the browser can, otherwise JPEG, quality 0.75. */
export async function compressForStorage(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("This browser cannot compress images.");
    ctx.drawImage(bitmap, 0, 0, w, h);
    const webp = await toBlob(canvas, "image/webp", QUALITY);
    if (webp?.size && webp.type === "image/webp") return webp;
    const jpeg = await toBlob(canvas, "image/jpeg", QUALITY);
    if (!jpeg?.size) throw new Error("This image could not be compressed.");
    return jpeg;
  } finally {
    bitmap.close();
  }
}
