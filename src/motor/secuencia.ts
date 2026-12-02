/**
 * Ritmo global: elige una alternativa por pliego maximizando la calidad de cada
 * pliego menos las repeticiones entre pliegos vecinos (algoritmo de Viterbi).
 */
import type { DisenoPliego } from './tipos';

export function penalizacionRitmo(a: DisenoPliego, b: DisenoPliego): number {
  let p = 0;
  if (a.esquemaId === b.esquemaId) p += 0.6;
  else if (a.familia === b.familia) p += 0.35;
  if (a.densidad > 1 && b.densidad > 1 && a.ladoProtagonista === b.ladoProtagonista && a.ladoProtagonista !== 0.5) p += 0.12;
  if (a.familia === 'doble' && b.familia === 'doble') p += 0.4;
  if (a.densidad >= 5 && b.densidad >= 5) p += 0.15;
  if (a.densidad === 1 && b.densidad === 1) p += 0.15;
  return p;
}

/**
 * @param opciones alternativas de cada pliego (la primera es la de mayor puntuación)
 * @param pesoRitmo peso del ritmo frente a la calidad individual
 * @returns índice elegido para cada pliego
 */
export function elegirSecuencia(opciones: DisenoPliego[][], pesoRitmo: number, ajuste?: (s: number, k: number) => number): number[] {
  const n = opciones.length;
  if (!n) return [];
  const factor = pesoRitmo / 4;
  const val = (s: number, k: number) => opciones[s]![k]!.total + (ajuste ? ajuste(s, k) : 0);
  let prev = opciones[0]!.map((_, k) => val(0, k));
  const back: number[][] = [opciones[0]!.map(() => -1)];
  for (let s = 1; s < n; s++) {
    const cur: number[] = [];
    const bk: number[] = [];
    for (let k = 0; k < opciones[s]!.length; k++) {
      let mejor = -Infinity;
      let arg = 0;
      for (let j = 0; j < opciones[s - 1]!.length; j++) {
        const v = prev[j]! - factor * penalizacionRitmo(opciones[s - 1]![j]!, opciones[s]![k]!);
        if (v > mejor) {
          mejor = v;
          arg = j;
        }
      }
      cur.push(mejor + val(s, k));
      bk.push(arg);
    }
    prev = cur;
    back.push(bk);
  }
  let k = prev.indexOf(Math.max(...prev));
  const res = new Array<number>(n);
  for (let s = n - 1; s >= 0; s--) {
    res[s] = k;
    k = back[s]![k]!;
  }
  return res;
}
