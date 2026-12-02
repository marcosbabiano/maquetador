import type { ColorLab, FotoMotor } from './tipos';
import { UMBRALES } from './config';

const POP = new Uint8Array(256);
for (let i = 0; i < 256; i++) POP[i] = (i & 1) + POP[i >> 1]!;

export function hamming(a: string, b: string): number {
  if (a.length !== b.length) return 64;
  let d = 0;
  for (let i = 0; i < a.length; i += 2) {
    const x = parseInt(a.slice(i, i + 2), 16) ^ parseInt(b.slice(i, i + 2), 16);
    d += POP[x]!;
  }
  return d;
}

export function sonSimilares(a: FotoMotor, b: FotoMotor): boolean {
  if (!a.hash || !b.hash) return false;
  return hamming(a.hash, b.hash) <= UMBRALES.hammingSimilar;
}

export function deltaE(a: ColorLab, b: ColorLab): number {
  return Math.hypot(a.l - b.l, a.a - b.a, a.b - b.b);
}

/**
 * Importancia de una foto para ser protagonista (0..1):
 * valoración de Lightroom, favorita, caras, nitidez.
 */
export function importancia(f: FotoMotor): number {
  const val = f.valoracion > 0 ? f.valoracion / 5 : 0.4;
  const fav = f.favorita ? 1 : 0;
  let caras = 0;
  if (f.caras.length) {
    const mayor = Math.max(...f.caras.map((c) => c.w * c.h));
    caras = Math.min(1, Math.sqrt(mayor) / 0.35) * 0.8 + Math.min(f.caras.length, 4) * 0.05;
  }
  const nit = f.nitidez ?? 0.6;
  return Math.min(1, 0.38 * val + 0.3 * fav + 0.2 * caras + 0.12 * nit);
}
