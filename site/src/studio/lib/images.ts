// Photo conversion in the browser, matching the site's own image tools
// (tools/process.mjs and tools/make-small.mjs): a 2000px WebP for the page and
// a 900px "-sm" copy for phones. Browsers that cannot write WebP get JPEG.

export const FULL = { long: 2000, quality: 0.78 };
export const SMALL = { long: 900, quality: 0.72 };

export interface Converted { blob: Blob; ext: 'webp' | 'jpg'; width: number; height: number }

/** Decodes a photo (respecting its camera rotation). HEIC and RAW files fail in most browsers. */
export async function decode(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error(`${file.name}: this browser cannot read the file. Export it as JPEG first (HEIC and RAW are not supported).`);
  }
}

/** Resizes so the long side is at most `long` px (never enlarges) and encodes it. */
export async function encode(img: ImageBitmap, { long, quality }: { long: number; quality: number }): Promise<Converted> {
  const scale = Math.min(1, long / Math.max(img.width, img.height));
  const width = Math.round(img.width * scale);
  const height = Math.round(img.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);
  const toBlob = (type: string) => new Promise<Blob | null>((ok) => canvas.toBlob(ok, type, quality));
  const webp = await toBlob('image/webp');
  if (webp?.type === 'image/webp') return { blob: webp, ext: 'webp', width, height };
  const jpeg = await toBlob('image/jpeg');
  if (!jpeg) throw new Error('Could not convert this photo.');
  return { blob: jpeg, ext: 'jpg', width, height };
}

/** Blob -> base64 (without the "data:…;base64," prefix). */
export const toBase64 = (blob: Blob) => new Promise<string>((ok, fail) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).split(',')[1] ?? '');
  r.onerror = () => fail(r.error);
  r.readAsDataURL(blob);
});

/** Gallery layout the site uses for a photo's shape: wide photos full width, the rest in pairs. */
export const layoutFor = (width: number, height: number) => (width > height * 1.1 ? 'full' : 'half');

/** "DSC_0412 (1).JPG" -> "dsc-0412-1" */
export const baseName = (file: string) => file.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'photo';
