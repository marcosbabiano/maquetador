import { crearAzar } from '../azar';
import type { Cara, FotoMotor } from '../tipos';

export interface OpcionesSesion {
  n: number;
  semilla?: number;
  /** Proporción de verticales (0..1). */
  verticales?: number;
  conCaras?: number;
  rafagas?: number;
}

const PROPS_H = [3 / 2, 3 / 2, 3 / 2, 4 / 3, 16 / 9];
const PROPS_V = [2 / 3, 2 / 3, 3 / 4, 4 / 5];

function hashAleatorio(azar: () => number): string {
  let s = '';
  for (let i = 0; i < 16; i++) s += Math.floor(azar() * 16).toString(16);
  return s;
}

/** Variante de un hash cambiando pocos bits (foto casi igual). */
function hashCercano(h: string, azar: () => number, bits = 4): string {
  const arr = h.split('').map((c) => parseInt(c, 16));
  for (let i = 0; i < bits; i++) {
    const pos = Math.floor(azar() * 16);
    arr[pos] = arr[pos]! ^ (1 << Math.floor(azar() * 4));
  }
  return arr.map((v) => v.toString(16)).join('');
}

/** Genera una sesión sintética: momentos separados por saltos de tiempo, ráfagas y caras. */
export function sesionSintetica(op: OpcionesSesion): FotoMotor[] {
  const azar = crearAzar(op.semilla ?? 1);
  const fotos: FotoMotor[] = [];
  let t = Date.UTC(2026, 5, 20, 10, 0, 0);
  let hashPrevio = hashAleatorio(azar);
  for (let i = 0; i < op.n; i++) {
    // Cambio de momento cada ~25 fotos (salto de 20–60 minutos)
    if (i > 0 && azar() < 0.04) t += (20 + azar() * 40) * 60_000;
    else t += (5 + azar() * 60) * 1000;
    const vertical = azar() < (op.verticales ?? 0.35);
    const prop = vertical ? PROPS_V[Math.floor(azar() * PROPS_V.length)]! : PROPS_H[Math.floor(azar() * PROPS_H.length)]!;
    const lado = 6000;
    const ancho = prop >= 1 ? lado : Math.round(lado * prop);
    const alto = prop >= 1 ? Math.round(lado / prop) : lado;
    const caras: Cara[] = [];
    if (azar() < (op.conCaras ?? 0.7)) {
      const nc = 1 + Math.floor(azar() * 3);
      for (let c = 0; c < nc; c++) {
        const w = 0.05 + azar() * 0.12;
        const h = w * (ancho / alto) * 1.25;
        caras.push({ x: 0.1 + azar() * (0.8 - w), y: 0.1 + azar() * (0.5 - Math.min(h, 0.4)), w, h: Math.min(h, 0.4), confianza: 0.9 });
      }
    }
    const enRafaga = i > 0 && azar() < (op.rafagas ?? 0.15);
    const hash = enRafaga ? hashCercano(hashPrevio, azar) : hashAleatorio(azar);
    hashPrevio = hash;
    fotos.push({
      id: `f${String(i).padStart(4, '0')}`,
      nombre: `MB_${String(1000 + i)}.jpg`,
      ancho,
      alto,
      fecha: t,
      valoracion: azar() < 0.15 ? 5 : azar() < 0.4 ? 4 : azar() < 0.7 ? 3 : 0,
      caras,
      interes: caras.length ? null : { x: 0.3, y: 0.25, w: 0.4, h: 0.5 },
      color: { l: 40 + azar() * 40, a: (azar() - 0.5) * 30, b: (azar() - 0.3) * 40 },
      bn: azar() < 0.05,
      nitidez: 0.4 + azar() * 0.6,
      hash,
    });
  }
  return fotos;
}
