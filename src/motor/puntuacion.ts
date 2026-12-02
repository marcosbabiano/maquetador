/**
 * Puntuación de diseños. Cada criterio devuelve un valor 0..1.
 */
import { UMBRALES } from './config';
import { calcularEncuadre, carasRelevantes, perdidaRecorte } from './encuadre';
import { area, cajaFotoEnPliego, conSangrado, cruzaPliegue, encajarEn, interseccion, paginaDe, zonaPliegue, bordesEnCorte } from './geometria';
import { deltaE, importancia, sonSimilares } from './similitud';
import type { Aviso, Criterio, Desglose, Encuadre, Formato, FotoMotor, HuecoEsquema, Pesos, Rect } from './tipos';

export interface HuecoEvaluado {
  rect: Rect;
  rectSangre: Rect;
  foto: FotoMotor;
  encuadre: Encuadre;
  perdida: number;
  penCaras: number;
  ppp: number;
  sangre: boolean;
  avisos: Aviso[];
}

/** Coloca una foto en un hueco de esquema y mide recorte, caras y resolución. */
export function evaluarHueco(f: Formato, h: HuecoEsquema, foto: FotoMotor, pagina: number): HuecoEvaluado {
  const prop = foto.ancho / foto.alto;
  const rect = h.ajuste === 'encajar' ? encajarEn(h.rect, prop, h.ancla ?? 'centro', pagina >= 1 ? 1 : 0) : h.rect;
  const rectSangre = conSangrado(f, rect);
  // El encuadre se calcula sobre el rectángulo con sangrado (es lo que se imprime).
  const encuadre = calcularEncuadre(foto, rectSangre.w / rectSangre.h);
  const perdida = perdidaRecorte(encuadre);
  const avisos: Aviso[] = [];
  let pen = 0;

  const bordes = bordesEnCorte(f, rect);
  const segura = f.zonaSegura;
  const pliegue = cruzaPliegue(f, rect) ? zonaPliegue(f) : null;
  for (const c of carasRelevantes(foto)) {
    const cr = cajaFotoEnPliego(c, encuadre, rectSangre);
    const visible = interseccion(cr, rect);
    const frac = visible ? area(visible) / area(cr) : 0;
    if (frac < 0.97) {
      pen += frac < 0.6 ? 1 : 0.7;
      avisos.push({ tipo: 'cara-cortada', fotoId: foto.id, detalle: `Cara cortada (${Math.round(frac * 100)} % visible)` });
      continue;
    }
    if (pliegue && interseccion(cr, pliegue)) {
      pen += 1;
      avisos.push({ tipo: 'cara-pliegue', fotoId: foto.id, detalle: 'Cara en la zona del pliegue' });
    }
    // Respiración respecto a los bordes del hueco
    const minLado = Math.min(rect.w, rect.h);
    const dIzq = cr.x - rect.x;
    const dDer = rect.x + rect.w - (cr.x + cr.w);
    const dArr = cr.y - rect.y;
    const dAba = rect.y + rect.h - (cr.y + cr.h);
    const lim = (enCorte: boolean) => (enCorte ? segura : minLado * 0.03);
    const cerca =
      (dIzq < lim(bordes.izq) ? 1 : 0) + (dDer < lim(bordes.der) ? 1 : 0) + (dArr < lim(bordes.arr) ? 0.6 : 0) + (dAba < lim(bordes.aba) ? 1 : 0);
    if (cerca > 0) {
      pen += 0.2 * cerca;
      if (bordes.izq || bordes.der || bordes.arr || bordes.aba)
        avisos.push({ tipo: 'cara-borde', fotoId: foto.id, detalle: 'Cara fuera de la zona segura' });
    }
  }
  // Zona de interés sin caras: penaliza perder gran parte de ella
  if (!foto.caras.length && foto.interes) {
    const ir = cajaFotoEnPliego(foto.interes, encuadre, rectSangre);
    const vis = interseccion(ir, rect);
    const frac = vis ? area(vis) / area(ir) : 0;
    if (frac < 0.85) pen += (0.85 - frac) * 0.8;
  }
  const ppp = (foto.ancho * encuadre.w) / (rectSangre.w / 25.4);
  if (ppp < UMBRALES.pppMinimo) avisos.push({ tipo: 'baja-resolucion', fotoId: foto.id, detalle: `${Math.round(ppp)} ppp efectivos` });
  if (perdida > 0.3) avisos.push({ tipo: 'recorte-fuerte', fotoId: foto.id, detalle: `Recorte del ${Math.round(perdida * 100)} %` });
  return { rect, rectSangre, foto, encuadre, perdida, penCaras: pen, ppp, sangre: bordes.izq || bordes.der || bordes.arr || bordes.aba, avisos };
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export function puntRecorte(hs: HuecoEvaluado[]): number {
  let s = 0;
  let a = 0;
  for (const h of hs) {
    const ar = area(h.rect);
    s += h.perdida * ar;
    a += ar;
  }
  const media = a ? s / a : 0;
  const peor = Math.max(0, ...hs.map((h) => h.perdida));
  // Un recorte ligero (≤ 6 %) es normal en maquetación y apenas penaliza.
  return clamp01(1 - Math.max(0, media - 0.08) / 0.34 - Math.max(0, peor - 0.32) * 1.5);
}

export function puntCaras(hs: HuecoEvaluado[]): number {
  return clamp01(1 - hs.reduce((s, h) => s + h.penCaras, 0) * 0.5);
}

export function puntResolucion(hs: HuecoEvaluado[]): number {
  let peor = 1;
  for (const h of hs) {
    let v = 1;
    if (h.ppp < UMBRALES.pppMinimo) v = 0.1 * (h.ppp / UMBRALES.pppMinimo);
    else if (h.ppp < UMBRALES.pppDeseable) v = 0.4 + 0.6 * ((h.ppp - UMBRALES.pppMinimo) / (UMBRALES.pppDeseable - UMBRALES.pppMinimo));
    peor = Math.min(peor, v);
  }
  return peor;
}

export function puntJerarquia(hs: HuecoEvaluado[], areaPagina = 0): number {
  if (hs.length <= 1) {
    // Una sola foto: mejor cuanto más presencia tenga (salvo que sea intencionadamente pequeña)
    if (!areaPagina || !hs[0]) return 1;
    return 0.7 + 0.3 * clamp01(area(hs[0].rect) / areaPagina / 0.55);
  }
  const orden = [...hs].sort((a, b) => area(b.rect) - area(a.rect));
  const r = area(orden[0]!.rect) / area(orden[1]!.rect);
  const base = clamp01((r - 1) / (UMBRALES.relacionJerarquia - 1));
  const imps = hs.map((h) => importancia(h.foto));
  const maxImp = Math.max(...imps);
  const impHeroe = importancia(orden[0]!.foto);
  const acierto = maxImp > 0 ? impHeroe / maxImp : 1;
  const tam = areaPagina ? clamp01(area(orden[0]!.rect) / areaPagina / 0.45) : 1;
  return (0.6 * base + 0.4 * acierto * (0.4 + 0.6 * base)) * (0.55 + 0.45 * tam);
}

/** Inversiones respecto a la hora de captura en el orden de lectura. */
export function puntCronologia(fotosEnLectura: FotoMotor[], indiceOrden: Map<string, number>): number {
  const n = fotosEnLectura.length;
  if (n <= 1) return 1;
  const pos = fotosEnLectura.map((f) => indiceOrden.get(f.id) ?? 0);
  let inv = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (pos[i]! > pos[j]!) inv++;
  return 1 - inv / ((n * (n - 1)) / 2);
}

export function puntColor(fotos: FotoMotor[]): number {
  if (fotos.length <= 1) return 1;
  const bn = fotos.filter((f) => f.bn).length;
  if (bn > 0 && bn < fotos.length) return 0.25;
  const cs = fotos.map((f) => f.color).filter((c): c is NonNullable<typeof c> => !!c);
  if (cs.length < 2) return 0.85;
  let s = 0;
  let k = 0;
  for (let i = 0; i < cs.length; i++)
    for (let j = i + 1; j < cs.length; j++) {
      s += deltaE(cs[i]!, cs[j]!);
      k++;
    }
  return clamp01(1 - (s / k - 12) / 45);
}

export function puntSimilares(fotos: FotoMotor[]): number {
  let pares = 0;
  for (let i = 0; i < fotos.length; i++) for (let j = i + 1; j < fotos.length; j++) if (sonSimilares(fotos[i]!, fotos[j]!)) pares++;
  return clamp01(1 - 0.45 * pares);
}

export function puntEquilibrio(f: Formato, hs: HuecoEvaluado[], conPaginaVacia: boolean, ocupacionObjetivo = 0.5): number {
  const n = hs.length;
  let izq = 0;
  let der = 0;
  for (const h of hs) {
    const p = paginaDe(f, h.rect);
    const a = area(h.rect);
    if (p === 0) izq += a;
    else if (p === 1) der += a;
    else {
      izq += a / 2;
      der += a / 2;
    }
  }
  let v: number;
  if (conPaginaVacia) {
    // Página en blanco intencionada: elegante con 1 foto, aceptable con 2, mala con más.
    v = (n === 1 ? 0.92 : n === 2 ? 0.6 : 0.2) * (ocupacionObjetivo >= 0.5 ? 0.45 : 1);
  } else {
    const ratio = Math.min(izq, der) / Math.max(izq, der, 1);
    v = 0.55 + 0.45 * clamp01(ratio / 0.45);
  }
  // Huecos demasiado pequeños para leerse bien
  const minimo = f.alto * 0.17;
  const pequenos = hs.filter((h) => Math.min(h.rect.w, h.rect.h) < minimo).length;
  v -= 0.18 * pequenos;
  // Ocupación de cada página con fotos: el exceso de papel en blanco resta
  const ap = f.anchoPagina * f.alto;
  const objetivo = ocupacionObjetivo;
  for (const a of [izq, der]) {
    if (a <= 0) continue;
    const fill = a / ap;
    if (fill < objetivo) v -= (objetivo - fill) * 1.6;
  }
  return clamp01(v);
}

export function totalPonderado(d: Desglose, pesos: Pesos): number {
  let s = 0;
  let w = 0;
  for (const k of Object.keys(d) as Criterio[]) {
    s += d[k] * pesos[k];
    w += pesos[k];
  }
  return w ? s / w : 0;
}

/**
 * Alineación: cada hueco debería compartir alguna línea (borde o centro) con otro
 * hueco o con los márgenes; las "casi alineaciones" (a pocos mm) penalizan.
 */
export function puntAlineacion(f: Formato, e: { margen: number; margenInterior: number }, hs: HuecoEvaluado[]): number {
  if (!hs.length) return 1;
  const tol = 0.6;
  const casi = 5;
  const W = f.anchoPagina;
  const refY = [0, f.alto, e.margen, f.alto - e.margen, f.alto / 2];
  const refX = [0, W, 2 * W, e.margen, W - e.margenInterior, W + e.margenInterior, 2 * W - e.margen, W / 2, W * 1.5, W];
  const lineasY = hs.map((h) => [h.rect.y, h.rect.y + h.rect.h, h.rect.y + h.rect.h / 2]);
  const lineasX = hs.map((h) => [h.rect.x, h.rect.x + h.rect.w, h.rect.x + h.rect.w / 2]);
  let alineados = 0;
  let casiFallos = 0;
  const contar = (lineas: number[][], ref: number[]) => {
    let ok = 0;
    for (let i = 0; i < lineas.length; i++) {
      const otras = [...ref];
      for (let j = 0; j < lineas.length; j++) if (j !== i) otras.push(...lineas[j]!);
      const mias = lineas[i]!;
      if (mias.some((a) => otras.some((b) => Math.abs(a - b) <= tol))) ok++;
      // Bordes (no centros) casi alineados
      for (const a of mias.slice(0, 2))
        for (const b of otras) {
          const d = Math.abs(a - b);
          if (d > tol && d < casi) {
            casiFallos++;
            break;
          }
        }
    }
    return ok;
  };
  alineados += contar(lineasY, refY);
  alineados += contar(lineasX, refX);
  const frac = alineados / (2 * hs.length);
  return Math.max(0, Math.min(1, frac - 0.06 * casiFallos));
}
