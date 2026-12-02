/**
 * Reparto de una secuencia de fotos en exactamente N pliegos (programación dinámica).
 * El coste de cada tramo es una estimación rápida; la composición fina viene después.
 */
import { importancia, sonSimilares } from './similitud';
import type { FotoMotor } from './tipos';

export interface OpcionesPaginacion {
  min: number;
  max: number;
  /** Estilo que llena las páginas: los pliegos de una sola foto se evitan. */
  rellenar?: boolean;
}

/** Saltos de tiempo normalizados 0..1 entre fotos consecutivas (índice i = salto antes de la foto i). */
export function saltosNormalizados(fotos: FotoMotor[]): number[] {
  const gaps = fotos.map((f, i) => {
    if (i === 0) return 0;
    const a = fotos[i - 1]!.fecha;
    const b = f.fecha;
    return a != null && b != null ? Math.max(0, b - a) : 0;
  });
  const positivos = gaps.filter((g) => g > 0).sort((a, b) => a - b);
  if (!positivos.length) return gaps.map(() => 0);
  const mediana = Math.max(positivos[Math.floor(positivos.length / 2)]!, 1000);
  const tope = Math.log1p(40);
  return gaps.map((g) => Math.min(1, Math.log1p(g / mediana) / tope));
}

export function costeTramo(fotos: FotoMotor[], saltos: number[], i: number, j: number, objetivo: number, rellenar = false): number {
  const L = j - i;
  let c = ((L - objetivo) / Math.max(objetivo, 1)) ** 2 * 1.2;
  // Empezar pliego en un salto de tiempo natural (cambio de momento) es bueno
  if (i > 0) c -= 0.6 * saltos[i]!;
  // Partir un momento por dentro del pliego es malo
  let maxInterno = 0;
  for (let t = i + 1; t < j; t++) maxInterno = Math.max(maxInterno, saltos[t]!);
  c += 0.45 * maxInterno;
  // Pliegos de una o dos fotos: solo merecen la pena con fotos importantes
  if (L <= 2) {
    let imp = 0;
    for (let t = i; t < j; t++) imp = Math.max(imp, importancia(fotos[t]!));
    c += (1 - imp) * (L === 1 ? 0.7 : 0.35);
    // Una vertical sola no puede ir a doble página: deja una página vacía
    if (L === 1 && fotos[i]!.alto > fotos[i]!.ancho) c += 1.6;
    if (L === 1 && rellenar) c += 0.9;
  }
  // Ráfagas casi idénticas en el mismo pliego
  let sim = 0;
  for (let a = i; a < j; a++) for (let b = a + 1; b < j && b < a + 4; b++) if (sonSimilares(fotos[a]!, fotos[b]!)) sim++;
  c += 0.12 * sim;
  return c;
}

/** Devuelve los cortes [inicio, fin) de cada pliego. */
export function paginar(fotos: FotoMotor[], pliegos: number, op: OpcionesPaginacion): [number, number][] {
  const n = fotos.length;
  if (pliegos <= 0 || n === 0) return [];
  const N = Math.min(pliegos, Math.ceil(n / Math.max(1, op.min)));
  const min = Math.max(1, Math.min(op.min, Math.floor(n / N)));
  const max = Math.max(op.max, Math.ceil(n / N));
  const objetivo = n / N;
  const saltos = saltosNormalizados(fotos);
  const INF = Number.POSITIVE_INFINITY;
  const D: Float64Array[] = Array.from({ length: N + 1 }, () => new Float64Array(n + 1).fill(INF));
  const P: Int32Array[] = Array.from({ length: N + 1 }, () => new Int32Array(n + 1).fill(-1));
  D[0]![0] = 0;
  for (let s = 1; s <= N; s++) {
    for (let j = s * min; j <= n; j++) {
      let mejor = INF;
      let arg = -1;
      for (let L = min; L <= max && L <= j; L++) {
        const i = j - L;
        const prev = D[s - 1]![i]!;
        if (prev === INF) continue;
        const v = prev + costeTramo(fotos, saltos, i, j, objetivo, op.rellenar);
        if (v < mejor) {
          mejor = v;
          arg = i;
        }
      }
      D[s]![j] = mejor;
      P[s]![j] = arg;
    }
  }
  if (D[N]![n] === INF) {
    // Sin solución con estos límites: reparto uniforme
    const res: [number, number][] = [];
    for (let s = 0; s < N; s++) res.push([Math.round((s * n) / N), Math.round(((s + 1) * n) / N)]);
    return res.filter(([a, b]) => b > a);
  }
  const cortes: [number, number][] = [];
  let j = n;
  for (let s = N; s >= 1; s--) {
    const i = P[s]![j]!;
    cortes.push([i, j]);
    j = i;
  }
  return cortes.reverse();
}

/** Reparto de pliegos entre capítulos: fijos si se indican, el resto proporcional a las fotos (mínimo 1). */
export function repartirPliegos(total: number, fotosPorCapitulo: number[], fijos: (number | undefined)[]): number[] {
  const res = fotosPorCapitulo.map((_, i) => fijos[i] ?? 0);
  const libres = fotosPorCapitulo.map((n, i) => (fijos[i] == null && n > 0 ? i : -1)).filter((i) => i >= 0);
  const resto = Math.max(0, total - res.reduce((a, b) => a + b, 0));
  if (!libres.length || resto === 0) return res;
  const totalFotos = libres.reduce((s, i) => s + fotosPorCapitulo[i]!, 0);
  const cuotas = libres.map((i) => ({ i, q: (fotosPorCapitulo[i]! / totalFotos) * resto }));
  for (const c of cuotas) res[c.i] = Math.max(resto >= libres.length ? 1 : 0, Math.floor(c.q));
  let quedan = resto - cuotas.reduce((s, c) => s + res[c.i]!, 0);
  const porFraccion = [...cuotas].sort((a, b) => (b.q % 1) - (a.q % 1));
  for (const c of porFraccion) {
    if (quedan <= 0) break;
    res[c.i]! += 1;
    quedan--;
  }
  // Si los mínimos se pasaron, se quita al capítulo con más pliegos sobre su cuota
  while (quedan < 0) {
    const c = [...cuotas].filter((x) => res[x.i]! > 1).sort((a, b) => res[b.i]! - b.q - (res[a.i]! - a.q))[0];
    if (!c) break;
    res[c.i]! -= 1;
    quedan++;
  }
  return res;
}
