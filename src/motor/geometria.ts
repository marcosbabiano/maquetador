import type { Caja, Estilo, Formato, Rect } from './tipos';

export const EPS = 0.01; // mm

export function area(r: Rect): number {
  return r.w * r.h;
}

export function interseccion(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  if (x2 <= x || y2 <= y) return null;
  return { x, y, w: x2 - x, h: y2 - y };
}

export function anchoPliego(f: Formato): number {
  return f.anchoPagina * 2;
}

export function rectPagina(f: Formato, pagina: 0 | 1): Rect {
  return { x: pagina * f.anchoPagina, y: 0, w: f.anchoPagina, h: f.alto };
}

/** Caja de contenido de una página según márgenes del estilo. */
export function cajaContenido(f: Formato, e: Estilo, pagina: 0 | 1): Rect {
  const exterior = e.margen;
  const interior = e.margenInterior;
  const x = pagina === 0 ? exterior : f.anchoPagina + interior;
  return { x, y: e.margen, w: f.anchoPagina - exterior - interior, h: f.alto - 2 * e.margen };
}

export function cajaPliegoCompleto(f: Formato): Rect {
  return { x: 0, y: 0, w: anchoPliego(f), h: f.alto };
}

/** Zona del pliego (centro del álbum) en coordenadas del pliego. */
export function zonaPliegue(f: Formato): Rect {
  return { x: f.anchoPagina - f.zonaPliegue, y: 0, w: f.zonaPliegue * 2, h: f.alto };
}

/** ¿El rectángulo cruza el centro del pliego? */
export function cruzaPliegue(f: Formato, r: Rect): boolean {
  return r.x < f.anchoPagina - EPS && r.x + r.w > f.anchoPagina + EPS;
}

export function paginaDe(f: Formato, r: Rect): number {
  if (cruzaPliegue(f, r)) return 0.5;
  return r.x + r.w / 2 < f.anchoPagina ? 0 : 1;
}

/** Qué bordes del rectángulo coinciden con el corte del pliego. */
export function bordesEnCorte(f: Formato, r: Rect) {
  const W = anchoPliego(f);
  return {
    izq: r.x <= EPS,
    der: r.x + r.w >= W - EPS,
    arr: r.y <= EPS,
    aba: r.y + r.h >= f.alto - EPS,
  };
}

/** Extiende al sangrado los bordes que tocan el corte. */
export function conSangrado(f: Formato, r: Rect): Rect {
  const b = bordesEnCorte(f, r);
  const s = f.sangrado;
  const x = b.izq ? r.x - s : r.x;
  const y = b.arr ? r.y - s : r.y;
  const x2 = b.der ? r.x + r.w + s : r.x + r.w;
  const y2 = b.aba ? r.y + r.h + s : r.y + r.h;
  return { x, y, w: x2 - x, h: y2 - y };
}

export function tocaCorte(f: Formato, r: Rect): boolean {
  const b = bordesEnCorte(f, r);
  return b.izq || b.der || b.arr || b.aba;
}

/** Caja de una foto (normalizada) llevada a mm dentro del hueco con su encuadre. */
export function cajaFotoEnPliego(caja: Caja, encuadre: Caja, hueco: Rect): Rect {
  const sx = hueco.w / encuadre.w;
  const sy = hueco.h / encuadre.h;
  return {
    x: hueco.x + (caja.x - encuadre.x) * sx,
    y: hueco.y + (caja.y - encuadre.y) * sy,
    w: caja.w * sx,
    h: caja.h * sy,
  };
}

/**
 * Orden de lectura de un conjunto de rectángulos: página izquierda primero,
 * después filas de arriba abajo y dentro de cada fila de izquierda a derecha.
 */
export function ordenLectura(f: Formato, rects: Rect[]): number[] {
  const idx = rects.map((_, i) => i);
  const pag = rects.map((r) => paginaDe(f, r));
  const antes = (a: number, b: number): number => {
    const ra = rects[a]!;
    const rb = rects[b]!;
    const pa = pag[a]!;
    const pb = pag[b]!;
    if (pa !== pb) {
      // Un hueco que cruza el pliego se lee según su posición vertical.
      if (pa !== 0.5 && pb !== 0.5) return pa - pb;
    }
    const solape = Math.min(ra.y + ra.h, rb.y + rb.h) - Math.max(ra.y, rb.y);
    if (solape > 0.5 * Math.min(ra.h, rb.h)) return ra.x - rb.x;
    return ra.y - rb.y;
  };
  // Ordenación por inserción: n pequeño y la comparación no es estrictamente transitiva.
  for (let i = 1; i < idx.length; i++) {
    let j = i;
    while (j > 0 && antes(idx[j - 1]!, idx[j]!) > 0) {
      const t = idx[j - 1]!;
      idx[j - 1] = idx[j]!;
      idx[j] = t;
      j--;
    }
  }
  return idx;
}

/** Ajusta un rectángulo a una proporción dentro de una caja, con ancla. */
export function encajarEn(caja: Rect, proporcion: number, ancla: string = 'centro', pagina = 0): Rect {
  const propCaja = caja.w / caja.h;
  let w: number;
  let h: number;
  if (proporcion > propCaja) {
    w = caja.w;
    h = caja.w / proporcion;
  } else {
    h = caja.h;
    w = caja.h * proporcion;
  }
  let x = caja.x + (caja.w - w) / 2;
  let y = caja.y + (caja.h - h) / 2;
  const interiorDerecha = pagina === 0; // en la página izquierda el interior está a la derecha
  // Anclas compuestas: «abajo-exterior», «arriba-interior»…
  for (const parte of ancla.split('-')) {
    switch (parte) {
      case 'arriba':
        y = caja.y;
        break;
      case 'abajo':
        y = caja.y + caja.h - h;
        break;
      case 'izquierda':
        x = caja.x;
        break;
      case 'derecha':
        x = caja.x + caja.w - w;
        break;
      case 'interior':
        x = interiorDerecha ? caja.x + caja.w - w : caja.x;
        break;
      case 'exterior':
        x = interiorDerecha ? caja.x : caja.x + caja.w - w;
        break;
    }
  }
  return { x, y, w, h };
}

export function proporcionFoto(foto: { ancho: number; alto: number }): number {
  return foto.ancho / foto.alto;
}

export function redondear(r: Rect, d = 1000): Rect {
  return {
    x: Math.round(r.x * d) / d,
    y: Math.round(r.y * d) / d,
    w: Math.round(r.w * d) / d,
    h: Math.round(r.h * d) / d,
  };
}
