import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { unzipSync } from 'fflate';
import { colorsFromThemeXml } from './themeHints.ts';
import type { ThemeImageInput } from './api.ts';

const IMAGE_MAX_EDGE = 1280;
const IMAGE_MAX_BYTES = 1_500_000;
const IMPORT_PDF_PAGES = 3;

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type PreparedImport = { images: ThemeImageInput[]; hints: string[] };

const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

export async function prepareThemeImport(files: File[]): Promise<PreparedImport> {
  const images: ThemeImageInput[] = [];
  const hints: string[] = [];
  for (const file of files) {
    if (file.type.startsWith('image/')) {
      images.push(await imageToJpeg(file));
    } else if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
      images.push(...(await pdfPages(file)));
    } else if (file.type === PPTX_MIME || file.name.toLowerCase().endsWith('.pptx')) {
      const pptx = await pptxParts(file);
      hints.push(...pptx.hints);
      if (pptx.thumbnail) images.push(pptx.thumbnail);
    } else {
      throw new Error(`Format non pris en charge : ${file.name}`);
    }
  }
  return { images, hints: [...new Set(hints)] };
}

async function imageToJpeg(file: Blob): Promise<ThemeImageInput> {
  const bitmap = await createImageBitmap(file);
  try {
    return canvasToJpeg(bitmap, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

// Rend une source sur un canevas (fond blanc, bord max 1280 px) et l'encode en JPEG.
function canvasToJpeg(source: CanvasImageSource, width: number, height: number): ThemeImageInput {
  const scale = Math.min(1, IMAGE_MAX_EDGE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Rendu d’image impossible.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL('image/jpeg', 0.85);
  const data = url.slice(url.indexOf(',') + 1);
  if (atob(data).length > IMAGE_MAX_BYTES) {
    const smaller = canvas.toDataURL('image/jpeg', 0.6).split(',')[1];
    return { mime: 'image/jpeg', data: smaller };
  }
  return { mime: 'image/jpeg', data };
}

async function pdfPages(file: File): Promise<ThemeImageInput[]> {
  const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  try {
    const doc = await task.promise;
    const images: ThemeImageInput[] = [];
    const count = Math.min(doc.numPages, IMPORT_PDF_PAGES);
    for (let n = 1; n <= count; n++) {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(1, IMAGE_MAX_EDGE / Math.max(base.width, base.height));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Rendu PDF impossible.');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      images.push(canvasToJpeg(canvas, canvas.width, canvas.height));
      page.cleanup();
    }
    return images;
  } finally {
    await task.destroy();
  }
}

// Un PPTX est une archive zip : on lit seulement la miniature (1re diapositive) et les couleurs du thème.
async function pptxParts(file: File): Promise<{ thumbnail: ThemeImageInput | null; hints: string[] }> {
  const entries = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (f) => f.name === 'docProps/thumbnail.jpeg' || f.name === 'ppt/theme/theme1.xml',
  });
  const xml = entries['ppt/theme/theme1.xml'];
  const hints = xml ? colorsFromThemeXml(new TextDecoder().decode(xml)) : [];
  const thumb = entries['docProps/thumbnail.jpeg'];
  if (!thumb) return { thumbnail: null, hints };
  const blob = new Blob([thumb], { type: 'image/jpeg' });
  const bitmap = await createImageBitmap(blob);
  try {
    return { thumbnail: canvasToJpeg(bitmap, bitmap.width, bitmap.height), hints };
  } finally {
    bitmap.close();
  }
}
