/**
 * Medidas de imagen puras (sin DOM) sobre buffers RGBA: color, nitidez, huella y saliencia.
 */
import type { Caja, ColorLab } from '@/motor';

function srgbALineal(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function rgbALab(r: number, g: number, b: number): ColorLab {
  const R = srgbALineal(r);
  const G = srgbALineal(g);
  const B = srgbALineal(b);
  const X = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047;
  const Y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
  const Z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(X);
  const fy = f(Y);
  const fz = f(Z);
  return { l: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };
}

/** Color medio en Lab y si la imagen es blanco y negro. */
export function colorMedio(rgba: Uint8ClampedArray): { color: ColorLab; bn: boolean } {
  let l = 0;
  let a = 0;
  let b = 0;
  let croma = 0;
  let n = 0;
  for (let p = 0; p < rgba.length; p += 16) {
    const lab = rgbALab(rgba[p]!, rgba[p + 1]!, rgba[p + 2]!);
    l += lab.l;
    a += lab.a;
    b += lab.b;
    croma += Math.hypot(lab.a, lab.b);
    n++;
  }
  return { color: { l: l / n, a: a / n, b: b / n }, bn: croma / n < 3.5 };
}

export function aGrises(rgba: Uint8ClampedArray): Float32Array {
  const g = new Float32Array(rgba.length / 4);
  for (let i = 0, p = 0; i < g.length; i++, p += 4) g[i] = 0.299 * rgba[p]! + 0.587 * rgba[p + 1]! + 0.114 * rgba[p + 2]!;
  return g;
}

/** Varianza del laplaciano: medida clásica de nitidez. */
export function varianzaLaplaciano(g: Float32Array, w: number, h: number): number {
  let s = 0;
  let s2 = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const v = 4 * g[i]! - g[i - 1]! - g[i + 1]! - g[i - w]! - g[i + w]!;
      s += v;
      s2 += v * v;
      n++;
    }
  }
  const m = s / n;
  return s2 / n - m * m;
}

/** Huella perceptual dHash de 64 bits a partir de una imagen de 9×8 en grises. */
export function dHash(g9x8: Float32Array): string {
  let hex = '';
  for (let fila = 0; fila < 8; fila++) {
    let byte = 0;
    for (let c = 0; c < 8; c++) {
      const i = fila * 9 + c;
      byte = (byte << 1) | (g9x8[i]! > g9x8[i + 1]! ? 1 : 0);
    }
    hex += byte.toString(16).padStart(2, '0');
  }
  return hex;
}

/**
 * Zona de interés aproximada: energía de gradientes con sesgo central suave.
 * Devuelve una caja normalizada alrededor del centro de masa de la energía.
 */
export function zonaInteres(g: Float32Array, w: number, h: number): Caja {
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let syy = 0;
  let total = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = g[i + 1]! - g[i - 1]!;
      const gy = g[i + w]! - g[i - w]!;
      const nx = x / w - 0.5;
      const ny = y / h - 0.5;
      const e = Math.hypot(gx, gy) * (1 - 0.8 * (nx * nx + ny * ny));
      const px = x / w;
      const py = y / h;
      sx += e * px;
      sy += e * py;
      sxx += e * px * px;
      syy += e * py * py;
      total += e;
    }
  }
  if (total <= 0) return { x: 0.25, y: 0.25, w: 0.5, h: 0.5 };
  const cx = sx / total;
  const cy = sy / total;
  const dx = Math.sqrt(Math.max(0, sxx / total - cx * cx));
  const dy = Math.sqrt(Math.max(0, syy / total - cy * cy));
  const ancho = Math.min(0.9, Math.max(0.2, dx * 2));
  const alto = Math.min(0.9, Math.max(0.2, dy * 2));
  const x = Math.min(1 - ancho, Math.max(0, cx - ancho / 2));
  const y = Math.min(1 - alto, Math.max(0, cy - alto / 2));
  return { x, y, w: ancho, h: alto };
}
