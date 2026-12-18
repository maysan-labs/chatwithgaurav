/**
 * Turn a picked image file into a small JPEG data URL.
 *
 * One helper for every upload input (profile photo, chat image, group avatar). It decodes the file
 * (browsers natively read JPG/PNG/WebP and, on iOS, HEIC), scales the longest side down to maxDim,
 * and re-encodes as JPEG — so a 12 MP phone photo that would fail the server's 8 MB limit or take
 * half a minute to upload arrives as a ~100–300 KB image instead.
 */
export async function fileToImageDataUrl(file, { maxDim = 1280, quality = 0.85, maxBytes = 2 * 1024 * 1024 } = {}) {
  if (!file || !file.type.startsWith("image/")) throw new Error("Please select an image file.");

  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("That image could not be read. Please use a JPG or PNG photo.");
  }

  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff"; // JPEG has no alpha — transparent PNGs would turn black otherwise
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();

  let out = canvas.toDataURL("image/jpeg", quality);
  let q = quality;
  while (out.length * 0.75 > maxBytes && q > 0.45) {
    q -= 0.1;
    out = canvas.toDataURL("image/jpeg", q);
  }
  return out;
}
