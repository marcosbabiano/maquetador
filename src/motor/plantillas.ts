/**
 * Biblioteca de plantillas + generación dinámica.
 *
 * Un pliego se construye combinando un "relleno" para cada página o con un
 * esquema que cruza el pliego (doble página, panorámica). Los rellenos salen de:
 *  - la biblioteca curada (proporciones relativas a la caja de contenido, por lo
 *    que se adaptan a cualquier formato), y
 *  - árboles guillotina dinámicos resueltos para las proporciones reales.
 */
import { componerArbol, firmaArbol, formasArbol } from './arboles';
import { cajaContenido, cajaPliegoCompleto, rectPagina, tocaCorte } from './geometria';
import type { Ancla, Estilo, Formato, HuecoEsquema, Rect } from './tipos';

export interface Relleno {
  id: string;
  familia: string;
  huecos: HuecoEsquema[];
  /** Si true, el orden de las fotos está fijado por el generador (árboles dinámicos). */
  ordenFijo: boolean;
  vacia?: boolean;
}

function sub(c: Rect, fx: number, fy: number, fw: number, fh: number): Rect {
  return { x: c.x + c.w * fx, y: c.y + c.h * fy, w: c.w * fw, h: c.h * fh };
}

function hueco(f: Formato, rect: Rect, ajuste: 'llenar' | 'encajar', ancla?: Ancla): HuecoEsquema {
  return { rect, ajuste, ancla, sangre: tocaCorte(f, rect) };
}

/** Espeja horizontalmente una sub-caja dentro de la página (para variantes interior/exterior). */
function espejar(c: Rect, r: Rect): Rect {
  return { x: c.x + (c.x + c.w - (r.x + r.w)), y: r.y, w: r.w, h: r.h };
}

/** Rellenos curados de una página para m fotos (sin depender de las proporciones). */
function rellenosBiblioteca(f: Formato, e: Estilo, pagina: 0 | 1, m: number): Relleno[] {
  const P = rectPagina(f, pagina);
  const C = cajaContenido(f, e, pagina);
  const g = e.separacion;
  const out: Relleno[] = [];
  const p = `p${pagina}`;
  const add = (id: string, familia: string, huecos: HuecoEsquema[]) =>
    out.push({ id: `${p}:${id}`, familia, huecos, ordenFijo: false });

  if (m === 0) {
    out.push({ id: `${p}:vacia`, familia: 'vacia', huecos: [], ordenFijo: true, vacia: true });
    return out;
  }
  // Caja con más aire (para composiciones respiradas)
  const aireH = Math.max(C.w * 0.12, 18);
  const aireV = Math.max(C.h * 0.12, 18);
  const A: Rect = { x: C.x + aireH, y: C.y + aireV, w: C.w - 2 * aireH, h: C.h - 2 * aireV };

  if (m === 1) {
    if (e.permitirSangre) add('sangre', 'sangre', [hueco(f, P, 'llenar')]);
    if (e.margen > 0) add('margen', 'margen', [hueco(f, C, 'llenar')]);
    add('encajar', 'encajada', [hueco(f, C, 'encajar', 'centro')]);
    add('aire', 'aire', [hueco(f, A, 'encajar', 'centro')]);
    // Foto respirada desplazada hacia el exterior (asimetría editorial)
    const D = sub(C, 0, 0.08, 0.78, 0.84);
    add('aire-exterior', 'aire', [hueco(f, pagina === 0 ? D : espejar(C, D), 'encajar', 'exterior')]);
    return out;
  }
  if (m === 2) {
    // Escalonadas: una mayor arriba-exterior y otra menor abajo-interior
    const r1 = sub(C, 0, 0, 0.64, 0.58);
    const r2 = sub(C, 0.46, 0.64, 0.54, 0.36);
    const v1 = pagina === 0 ? [r1, r2] : [espejar(C, r1), espejar(C, r2)];
    add('escalonadas', 'escalonadas', [hueco(f, v1[0]!, 'encajar', 'arriba-exterior'), hueco(f, v1[1]!, 'encajar', 'abajo-interior')]);
    // Principal + detalle
    const d1 = sub(C, 0, 0, 1, 0.7);
    const d2 = sub(C, 0.62, 0.7 + g / C.h, 0.38, 0.3 - g / C.h);
    add('principal-detalle', 'principal-detalle', [hueco(f, d1, 'llenar'), hueco(f, pagina === 0 ? d2 : espejar(C, d2), 'encajar', 'arriba-interior')]);
    return out;
  }
  // Rejillas regulares
  const rejillas: Record<number, [number, number][]> = {
    3: [[3, 1], [1, 3]],
    4: [[2, 2]],
    5: [],
    6: [[2, 3], [3, 2]],
  };
  for (const [cols, filas] of rejillas[m] ?? []) {
    const cw = (C.w - (cols - 1) * g) / cols;
    const ch = (C.h - (filas - 1) * g) / filas;
    const hs: HuecoEsquema[] = [];
    for (let r = 0; r < filas; r++)
      for (let c = 0; c < cols; c++) hs.push(hueco(f, { x: C.x + c * (cw + g), y: C.y + r * (ch + g), w: cw, h: ch }, 'encajar', 'centro'));
    // Rejilla regular que llena las celdas (las encajadas dejan bordes desiguales)
    add(`rejilla-${cols}x${filas}`, 'rejilla', hs.map((h) => ({ ...h, ajuste: 'llenar' as const })));
  }
  if (m === 3) {
    // Protagonista arriba a todo el ancho + dos detalles
    const top = sub(C, 0, 0, 1, 0.62);
    const bh = C.h * 0.38 - g;
    const bw = (C.w - g) / 2;
    add('l-superior', 'protagonista-apoyos', [
      hueco(f, top, 'llenar'),
      hueco(f, { x: C.x, y: top.y + top.h + g, w: bw, h: bh }, 'llenar'),
      hueco(f, { x: C.x + bw + g, y: top.y + top.h + g, w: bw, h: bh }, 'llenar'),
    ]);
  }
  return out;
}

/** Rellenos dinámicos (árboles guillotina) para las proporciones dadas. */
function rellenosDinamicos(f: Formato, e: Estilo, pagina: 0 | 1, props: number[]): Relleno[] {
  const m = props.length;
  if (m < 2 || m > 5) return [];
  const C = cajaContenido(f, e, pagina);
  const out: Relleno[] = [];
  const cajas: { caja: Rect; etiqueta: string }[] = [{ caja: C, etiqueta: 'c' }];
  const modos = e.rellenar || e.margen === 0 ? (['llenar'] as const) : (['llenar', 'exacto'] as const);
  const maxEst = e.rellenar ? 2.1 : 1.7;
  // Órdenes de las fotos a probar: el cronológico y, con pocas fotos, todos los demás
  const ordenes: number[][] = [Array.from({ length: m }, (_, i) => i)];
  if (m <= 3) {
    const extra = m === 2 ? [[1, 0]] : m === 3 ? [[0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]] : [];
    ordenes.push(...extra);
  } else if (m === 4) {
    ordenes.push([1, 0, 2, 3], [0, 1, 3, 2], [2, 3, 0, 1], [0, 2, 1, 3]);
  }
  for (const arbol of formasArbol(m)) {
    const firma = firmaArbol(arbol);
    for (const orden of ordenes) {
      const propsOrden = orden.map((i) => props[i]!);
      for (const { caja, etiqueta } of cajas) {
        for (const modo of modos) {
          // Ajuste repartido entre todas las fotos y, al llenar, concentrado en una sola
          const variantes: (number | undefined)[] = modo === 'llenar' && m === 2 ? [undefined, ...orden.map((_, h) => h)] : [undefined];
          for (const sola of variantes) {
            const comp = componerArbol(arbol, propsOrden, caja, e.separacion, modo, 'centro', pagina, sola);
            if (!comp) continue;
            if (modo === 'exacto' && comp.ocupacion > 0.93) continue;
            if (modo === 'llenar' && comp.estiramientos.some((x) => x > maxEst || x < 1 / maxEst)) continue;
            // huecos[i] debe corresponder a la foto i (orden fijo)
            const huecos: HuecoEsquema[] = new Array(m);
            orden.forEach((foto, hoja) => {
              const r = comp.rects[hoja]!;
              huecos[foto] = { rect: r, ajuste: 'llenar', sangre: tocaCorte(f, r), proporcionPrevista: propsOrden[hoja]! * comp.estiramientos[hoja]! };
            });
            out.push({
              id: `p${pagina}:dyn:${etiqueta}:${modo}:${firma}:${orden.join('')}${sola != null ? `:s${sola}` : ''}`,
              familia: modo === 'llenar' ? 'mosaico' : 'mosaico-aire',
              huecos,
              ordenFijo: true,
            });
          }
        }
      }
    }
  }
  return out;
}

/** Familias coherentes con cada estilo: «a sangre» no mezcla composiciones con aire. */
const FAMILIAS_SANGRE = new Set(['vacia', 'sangre', 'rejilla', 'protagonista-apoyos', 'mosaico']);

/** Familias que ocupan la página entera (sin aire sobrante). */
const FAMILIAS_LLENAS = new Set(['vacia', 'sangre', 'margen', 'rejilla', 'protagonista-apoyos', 'mosaico']);

export function rellenosPagina(f: Formato, e: Estilo, pagina: 0 | 1, props: number[]): Relleno[] {
  const todos = [...rellenosBiblioteca(f, e, pagina, props.length), ...rellenosDinamicos(f, e, pagina, props)];
  if (e.nombre === 'sangre') return todos.filter((r) => FAMILIAS_SANGRE.has(r.familia));
  if (e.rellenar) return todos.filter((r) => FAMILIAS_LLENAS.has(r.familia));
  return todos;
}

export interface EsquemaCruzado {
  id: string;
  familia: string;
  huecos: HuecoEsquema[];
  /** Fotos permitidas */
  n: number;
}

/** Esquemas que cruzan el pliego: doble página y panorámica con tira inferior. */
export function esquemasCruzados(f: Formato, e: Estilo, n: number, props: number[]): EsquemaCruzado[] {
  const out: EsquemaCruzado[] = [];
  const S = cajaPliegoCompleto(f);
  if (n === 1 && e.permitirDoble) {
    out.push({ id: 'x:doble', familia: 'doble', n: 1, huecos: [hueco(f, S, 'llenar')] });
    if (e.margen > 0) {
      const C: Rect = { x: e.margen, y: e.margen, w: S.w - 2 * e.margen, h: S.h - 2 * e.margen };
      out.push({ id: 'x:doble-margen', familia: 'doble', n: 1, huecos: [hueco(f, C, 'llenar')] });
    }
  }
  if (n >= 3 && n <= 5 && e.permitirDoble) {
    // Panorámica superior que cruza el pliego + tira inferior en cada página
    const g = e.separacion;
    const m = e.margen;
    const altoBanda = (f.alto - 2 * m) * 0.6;
    const banda: Rect = { x: m, y: m, w: S.w - 2 * m, h: altoBanda };
    const resto = n - 1;
    const izq = Math.ceil(resto / 2);
    const der = resto - izq;
    const y = m + altoBanda + g;
    const h = f.alto - m - y;
    const huecos: HuecoEsquema[] = [hueco(f, banda, 'llenar')];
    const fila = (pagina: 0 | 1, k: number, propsFila: number[]) => {
      if (k === 0) return;
      const C = cajaContenido(f, e, pagina);
      const caja: Rect = { x: C.x, y, w: C.w, h };
      const arbol = { t: 'H' as const, hijos: Array.from({ length: k }, (_, i) => ({ t: 'hoja' as const, i })) };
      const comp = k === 1 ? null : componerArbol(arbol, propsFila, caja, g, 'llenar', 'centro', pagina);
      if (k === 1) huecos.push(hueco(f, caja, e.rellenar ? 'llenar' : 'encajar', 'centro'));
      else if (comp) comp.rects.forEach((r) => huecos.push({ rect: r, ajuste: 'llenar', sangre: tocaCorte(f, r) }));
    };
    fila(0, izq, props.slice(1, 1 + izq));
    fila(1, der, props.slice(1 + izq));
    if (huecos.length === n) out.push({ id: `x:panoramica-${izq}-${der}`, familia: 'panoramica', n, huecos });
  }
  return out;
}
