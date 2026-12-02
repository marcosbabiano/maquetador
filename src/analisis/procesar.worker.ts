/// <reference lib="webworker" />
/**
 * Worker de importación: lee EXIF/XMP, decodifica respetando la orientación,
 * genera miniatura y vista, y analiza color, nitidez, huella, saliencia y caras.
 */
import * as Comlink from 'comlink';
import exifr from 'exifr';
import { detectarCaras } from './caras';
import { aGrises, colorMedio, dHash, varianzaLaplaciano, zonaInteres } from './imagen';
import type { MetadatosFoto, ResultadoProceso } from './tipos';

const LADO_VISTA = 1800;
const LADO_MINI = 560;

async function leerMeta(file: File): Promise<MetadatosFoto> {
  try {
    const m = await exifr.parse(file, {
      tiff: true,
      exif: true,
      xmp: true,
      icc: false,
      iptc: false,
      pick: ['DateTimeOriginal', 'CreateDate', 'SubSecTimeOriginal', 'Rating', 'Label', 'Make', 'Model'],
    });
    let fecha: number | null = null;
    const d = m?.DateTimeOriginal ?? m?.CreateDate;
    if (d instanceof Date && !isNaN(d.getTime())) {
      fecha = d.getTime();
      const sub = m?.SubSecTimeOriginal;
      if (sub != null) fecha += Math.round(Number(`0.${sub}`) * 1000) || 0;
    }
    const rating = Number(m?.Rating);
    return {
      fecha,
      valoracion: Number.isFinite(rating) ? rating : 0,
      etiqueta: typeof m?.Label === 'string' ? m.Label : null,
      camara: [m?.Make, m?.Model].filter(Boolean).join(' ') || null,
    };
  } catch {
    return { fecha: null, valoracion: 0, etiqueta: null, camara: null };
  }
}

async function reducir(fuente: ImageBitmap, lado: number): Promise<ImageBitmap> {
  const s = Math.min(1, lado / Math.max(fuente.width, fuente.height));
  return createImageBitmap(fuente, {
    resizeWidth: Math.max(1, Math.round(fuente.width * s)),
    resizeHeight: Math.max(1, Math.round(fuente.height * s)),
    resizeQuality: 'high',
  });
}

async function aBlob(bmp: ImageBitmap, calidad: number): Promise<Blob> {
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  c.getContext('2d')!.drawImage(bmp, 0, 0);
  return c.convertToBlob({ type: 'image/jpeg', quality: calidad });
}

function pixeles(bmp: ImageBitmap, w: number, h: number): Uint8ClampedArray {
  const c = new OffscreenCanvas(w, h);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h).data;
}

const api = {
  async procesar(file: File, base: string): Promise<ResultadoProceso> {
    const t0 = performance.now();
    const [meta, original] = await Promise.all([leerMeta(file), createImageBitmap(file, { imageOrientation: 'from-image' })]);
    const ancho = original.width;
    const alto = original.height;
    const vistaBmp = await reducir(original, LADO_VISTA);
    original.close();
    const miniBmp = await reducir(vistaBmp, LADO_MINI);
    const [vista, miniatura] = await Promise.all([aBlob(vistaBmp, 0.86), aBlob(miniBmp, 0.8)]);

    // Análisis a baja resolución
    const aw = 256;
    const ah = Math.max(1, Math.round((aw * alto) / ancho));
    const rgba = pixeles(miniBmp, aw, ah);
    const { color, bn } = colorMedio(rgba);
    const gris = aGrises(rgba);
    const interes = zonaInteres(gris, aw, ah);
    const nw = 640;
    const nh = Math.max(1, Math.round((nw * alto) / ancho));
    const nitidezBruta = varianzaLaplaciano(aGrises(pixeles(vistaBmp, nw, nh)), nw, nh);
    const hash = dHash(aGrises(pixeles(miniBmp, 9, 8)));
    let caras: Awaited<ReturnType<typeof detectarCaras>> = [];
    try {
      caras = await detectarCaras(vistaBmp, base);
    } catch (e) {
      console.warn('Detección de caras no disponible', e);
    }
    vistaBmp.close();
    miniBmp.close();
    return {
      meta,
      analisis: { ancho, alto, caras, interes, color, bn, nitidezBruta, hash, ms: Math.round(performance.now() - t0) },
      miniatura,
      vista,
    };
  },
};

export type ApiProcesar = typeof api;
Comlink.expose(api);
