/**
 * Composición dinámica por árboles de cortes guillotina.
 *
 * Cada nodo interno coloca a sus hijos en horizontal (H, misma altura) o en
 * vertical (V, misma anchura). Para un árbol y unas proporciones de foto dadas
 * se resuelven las medidas de forma exacta, de modo que cada hueco tenga la
 * proporción de su foto con separaciones constantes (idea de "Blocked Recursive
 * Image Composition"). Después, si se quiere llenar la caja, se estira de forma
 * uniforme y el exceso se reparte como recorte mínimo.
 */
import type { Rect } from './tipos';

export type Arbol = { t: 'hoja'; i: number } | { t: 'H' | 'V'; hijos: Arbol[] };

const cacheFormas = new Map<string, Arbol[]>();

/** Particiones de n en partes ordenadas de al menos 2 trozos. */
function composiciones(n: number): number[][] {
  const out: number[][] = [];
  const rec = (resto: number, actual: number[]) => {
    if (resto === 0) {
      if (actual.length >= 2) out.push([...actual]);
      return;
    }
    for (let k = 1; k <= resto; k++) {
      actual.push(k);
      rec(resto - k, actual);
      actual.pop();
    }
  };
  rec(n, []);
  return out;
}

function desplazar(a: Arbol, d: number): Arbol {
  if (a.t === 'hoja') return { t: 'hoja', i: a.i + d };
  return { t: a.t, hijos: a.hijos.map((h) => desplazar(h, d)) };
}

/** Árboles canónicos con n hojas cuya raíz es de tipo `tipo` (o una hoja si n=1). */
function formasConRaiz(n: number, tipo: 'H' | 'V'): Arbol[] {
  const clave = `${n}${tipo}`;
  const c = cacheFormas.get(clave);
  if (c) return c;
  const res: Arbol[] = [];
  if (n === 1) {
    res.push({ t: 'hoja', i: 0 });
  } else {
    const otro = tipo === 'H' ? 'V' : 'H';
    for (const partes of composiciones(n)) {
      // Producto cartesiano de las formas de cada parte (con raíz del tipo contrario).
      let parciales: Arbol[][] = [[]];
      let offset = 0;
      for (const p of partes) {
        const opciones = p === 1 ? [{ t: 'hoja', i: 0 } as Arbol] : formasConRaiz(p, otro);
        const siguiente: Arbol[][] = [];
        for (const parcial of parciales) {
          for (const o of opciones) siguiente.push([...parcial, desplazar(o, offset)]);
        }
        parciales = siguiente;
        offset += p;
      }
      for (const hijos of parciales) res.push({ t: tipo, hijos });
    }
  }
  cacheFormas.set(clave, res);
  return res;
}

/** Todos los árboles guillotina ordenados con n hojas (números de Schröder). */
export function formasArbol(n: number): Arbol[] {
  if (n <= 0) return [];
  if (n === 1) return [{ t: 'hoja', i: 0 }];
  return [...formasConRaiz(n, 'H'), ...formasConRaiz(n, 'V')];
}

export function firmaArbol(a: Arbol): string {
  if (a.t === 'hoja') return 'o';
  return `${a.t}(${a.hijos.map(firmaArbol).join(',')})`;
}

interface Lineal {
  /** ancho = A · alto + B */
  A: number;
  B: number;
}

function resolver(a: Arbol, props: number[], g: number, memo: Map<Arbol, Lineal>): Lineal {
  let r: Lineal;
  if (a.t === 'hoja') {
    r = { A: props[a.i]!, B: 0 };
  } else {
    const hs = a.hijos.map((h) => resolver(h, props, g, memo));
    const n = hs.length;
    if (a.t === 'H') {
      r = { A: hs.reduce((s, h) => s + h.A, 0), B: hs.reduce((s, h) => s + h.B, 0) + (n - 1) * g };
    } else {
      const inv = hs.reduce((s, h) => s + 1 / h.A, 0);
      const A = 1 / inv;
      const B = A * (hs.reduce((s, h) => s + h.B / h.A, 0) - (n - 1) * g);
      r = { A, B };
    }
  }
  memo.set(a, r);
  return r;
}

function colocar(a: Arbol, x: number, y: number, w: number, h: number, g: number, memo: Map<Arbol, Lineal>, out: Rect[]) {
  if (a.t === 'hoja') {
    out[a.i] = { x, y, w, h };
    return;
  }
  if (a.t === 'H') {
    let cx = x;
    for (const hijo of a.hijos) {
      const l = memo.get(hijo)!;
      const wi = l.A * h + l.B;
      colocar(hijo, cx, y, wi, h, g, memo, out);
      cx += wi + g;
    }
  } else {
    let cy = y;
    for (const hijo of a.hijos) {
      const l = memo.get(hijo)!;
      const hi = (w - l.B) / l.A;
      colocar(hijo, x, cy, w, hi, g, memo, out);
      cy += hi + g;
    }
  }
}

export interface ComposicionArbol {
  rects: Rect[];
  /** Factor de estiramiento aplicado a las proporciones (1 = sin recorte). */
  estiramiento: number;
  /** Factor por hoja. */
  estiramientos: number[];
  /** Fracción de la caja ocupada. */
  ocupacion: number;
}

function medidaRaiz(arbol: Arbol, props: number[], g: number, caja: Rect) {
  const memo = new Map<Arbol, Lineal>();
  const l = resolver(arbol, props, g, memo);
  let w = l.A * caja.h + l.B;
  let h = caja.h;
  if (w > caja.w) {
    w = caja.w;
    h = (caja.w - l.B) / l.A;
  }
  return { memo, w, h, l };
}

/**
 * Compone un árbol dentro de una caja.
 * - modo 'exacto': cada hueco con la proporción exacta de su foto; el sobrante queda como aire centrado.
 * - modo 'llenar': estira uniformemente para ocupar la caja entera (recorte mínimo y repartido).
 */
export function componerArbol(
  arbol: Arbol,
  props: number[],
  caja: Rect,
  separacion: number,
  modo: 'exacto' | 'llenar',
  alinear: 'centro' | 'interior' | 'exterior' = 'centro',
  pagina = 0,
  /** Si se indica, solo esa hoja absorbe el ajuste (el resto conserva su proporción exacta). */
  soloHoja?: number,
): ComposicionArbol | null {
  let s = 1;
  const factor = (i: number, f: number) => (soloHoja == null || i === soloHoja ? f : 1);
  if (modo === 'llenar') {
    // Busca s tal que el árbol ocupe exactamente la caja: ancho(H) == W.
    const anchoCon = (f: number) => {
      const memo = new Map<Arbol, Lineal>();
      const l = resolver(arbol, props.map((p, i) => p * factor(i, f)), separacion, memo);
      return l.A * caja.h + l.B;
    };
    let lo = Math.log(0.2);
    let hi = Math.log(5);
    if (anchoCon(Math.exp(lo)) > caja.w || anchoCon(Math.exp(hi)) < caja.w) return null;
    for (let it = 0; it < 40; it++) {
      const mid = (lo + hi) / 2;
      if (anchoCon(Math.exp(mid)) < caja.w) lo = mid;
      else hi = mid;
    }
    s = Math.exp((lo + hi) / 2);
  }
  const propsS = props.map((p, i) => p * factor(i, s));
  const { memo, w, h } = medidaRaiz(arbol, propsS, separacion, caja);
  if (!(w > 0 && h > 0)) return null;
  let x = caja.x + (caja.w - w) / 2;
  const y = caja.y + (caja.h - h) / 2;
  if (alinear !== 'centro') {
    const haciaDerecha = (alinear === 'interior') === (pagina === 0);
    x = haciaDerecha ? caja.x + caja.w - w : caja.x;
  }
  const rects: Rect[] = new Array(props.length);
  colocar(arbol, x, y, w, h, separacion, memo, rects);
  for (const r of rects) {
    if (!r || !(r.w > 1) || !(r.h > 1)) return null;
  }
  // Si no llena la caja (por ejemplo, la hoja sola no da para tanto), se descarta
  if (modo === 'llenar' && (Math.abs(w - caja.w) > 0.5 || Math.abs(h - caja.h) > 0.5)) return null;
  return { rects, estiramiento: s, estiramientos: props.map((_, i) => factor(i, s)), ocupacion: (w * h) / (caja.w * caja.h) };
}
