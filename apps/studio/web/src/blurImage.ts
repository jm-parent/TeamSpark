import type { Rect } from './tourReview';

const BLOCK = 24;

// Pixellisation : irréversible, indépendante de ctx.filter (absent de Safari), bloc proportionnel à la largeur de l'image.
export async function blurImage(file: File, rects: Rect[]): Promise<File> {
  if (!rects.length) return file;
  const bitmap = await createImageBitmap(file);
  try {
    const block = Math.max(BLOCK, Math.round(bitmap.width / 50));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const g = canvas.getContext('2d');
    if (!g) throw new Error('Canvas indisponible.');
    g.drawImage(bitmap, 0, 0);
    g.imageSmoothingEnabled = false;
    for (const r of rects) {
      const x = Math.floor(r.x * bitmap.width);
      const y = Math.floor(r.y * bitmap.height);
      const w = Math.max(1, Math.ceil(r.w * bitmap.width));
      const h = Math.max(1, Math.ceil(r.h * bitmap.height));
      const small = document.createElement('canvas');
      small.width = Math.max(1, Math.round(w / block));
      small.height = Math.max(1, Math.round(h / block));
      small.getContext('2d')!.drawImage(bitmap, x, y, w, h, 0, 0, small.width, small.height);
      g.drawImage(small, 0, 0, small.width, small.height, x, y, w, h);
    }
    const type = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Export de la capture impossible.'))), type, 0.92),
    );
    return new File([blob], file.name, { type });
  } finally {
    bitmap.close();
  }
}