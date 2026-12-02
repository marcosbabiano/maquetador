/**
 * Composición de un pliego: genera candidatos (biblioteca + dinámicos + cruzados),
 * asigna fotos a huecos, reencuadra, puntúa y devuelve las mejores alternativas.
 */
import { UMBRALES } from './config';
import { area, cajaContenido, ordenLectura, paginaDe } from './geometria';
import { esquemasCruzados, rellenosPagina, type Relleno } from './plantillas';
import {
  evaluarHueco,
  puntCaras,
  puntColor,
  puntCronologia,
  puntEquilibrio,
  puntJerarquia,
  puntRecorte,
  puntResolucion,
  puntSimilares,
  puntAlineacion,
  totalPonderado,
  type HuecoEvaluado,
} from './puntuacion';
import { importancia } from './similitud';
import type { Aviso, Desglose, DisenoPliego, Estilo, Formato, FotoMotor, HuecoEsquema, HuecoMaquetado, Pesos, Rol } from './tipos';

export interface ContextoComposicion {
  formato: Formato;
  estilo: Estilo;
  pesos: Pesos;
  /** Posición cronológica de cada foto en el álbum. */
  indiceOrden: Map<string, number>;
  alternativas: number;
  /** Familia que se intenta mantener al recomponer. */
  familiaPreferida?: string;
  /** Máximo de opciones por página que pasan a combinarse. */
  podaPagina?: number;
  /** Admite recortes por encima del máximo (último recurso). */
  relajado?: boolean;
}

/** Ocupación mínima deseable de una página con fotos según el estilo. */
const OCUPACION: Record<string, number> = { clasico: 0.52, sangre: 0.7, aire: 0.36 };

interface OpcionPagina {
  relleno: Relleno;
  huecos: HuecoEvaluado[];
  local: number;
}

function permutaciones(n: number): number[][] {
  const res: number[][] = [];
  const a = Array.from({ length: n }, (_, i) => i);
  const rec = (k: number) => {
    if (k === n) {
      res.push([...a]);
      return;
    }
    for (let i = k; i < n; i++) {
      [a[k], a[i]] = [a[i]!, a[k]!];
      rec(k + 1);
      [a[k], a[i]] = [a[i]!, a[k]!];
    }
  };
  rec(0);
  return res;
}
const cachePerm = new Map<number, number[][]>();
function perms(n: number): number[][] {
  let p = cachePerm.get(n);
  if (!p) {
    p = permutaciones(n);
    cachePerm.set(n, p);
  }
  return p;
}

/** Afinidad entre importancia de la foto y tamaño de su hueco (1 = la mejor foto en el hueco mayor). */
function alineacionImportancia(hs: HuecoEvaluado[]): number {
  if (hs.length <= 1) return 1;
  const imps = hs.map((h) => importancia(h.foto));
  const areas = hs.map((h) => area(h.rect));
  let real = 0;
  for (let i = 0; i < hs.length; i++) real += imps[i]! * areas[i]!;
  const si = [...imps].sort((a, b) => b - a);
  const sa = [...areas].sort((a, b) => b - a);
  const sMin = [...areas].sort((a, b) => a - b);
  let max = 0;
  let min = 0;
  for (let i = 0; i < hs.length; i++) {
    max += si[i]! * sa[i]!;
    min += si[i]! * sMin[i]!;
  }
  return max - min < 1e-9 ? 1 : (real - min) / (max - min);
}

function asignarHuecos(
  ctx: ContextoComposicion,
  huecos: HuecoEsquema[],
  fotos: FotoMotor[],
  ordenFijo: boolean,
): { huecos: HuecoEvaluado[]; local: number } | null {
  const f = ctx.formato;
  const m = huecos.length;
  if (m !== fotos.length) return null;
  const paginas = huecos.map((h) => paginaDe(f, h.rect));
  // Matriz hueco × foto evaluada una sola vez
  const cache = new Map<number, HuecoEvaluado>();
  const ev = (s: number, p: number) => {
    const k = s * 16 + p;
    let v = cache.get(k);
    if (!v) {
      v = evaluarHueco(f, huecos[s]!, fotos[p]!, paginas[s]!);
      cache.set(k, v);
    }
    return v;
  };
  const lectura = ordenLectura(
    f,
    huecos.map((h) => h.rect),
  );
  const candidatos: number[][] = ordenFijo || m > 5 ? [Array.from({ length: m }, (_, i) => i)] : perms(m);
  // En orden fijo la foto i va al hueco i (lo garantiza el generador dinámico).
  let mejor: { huecos: HuecoEvaluado[]; local: number } | null = null;
  for (const perm of candidatos) {
    // perm[s] = índice de foto en el hueco s
    const hs = perm.map((p, s) => ev(s, p));
    if (!ctx.relajado && hs.some((h) => h.perdida > UMBRALES.recorteMaximo)) continue;
    const enLectura = lectura.map((s) => hs[s]!.foto);
    const local =
      1.2 * puntRecorte(hs) +
      1.6 * puntCaras(hs) +
      1.0 * puntResolucion(hs) +
      0.6 * puntCronologia(enLectura, ctx.indiceOrden) +
      0.7 * alineacionImportancia(hs);
    if (!mejor || local > mejor.local) mejor = { huecos: hs, local };
  }
  return mejor;
}

function opcionesPagina(ctx: ContextoComposicion, fotos: FotoMotor[], pagina: 0 | 1): OpcionPagina[] {
  const props = fotos.map((x) => x.ancho / x.alto);
  const rellenos = rellenosPagina(ctx.formato, ctx.estilo, pagina, props);
  const out: OpcionPagina[] = [];
  for (const r of rellenos) {
    if (r.vacia) {
      if (fotos.length === 0) out.push({ relleno: r, huecos: [], local: 0 });
      continue;
    }
    if (r.huecos.length !== fotos.length) continue;
    const a = asignarHuecos(ctx, r.huecos, fotos, r.ordenFijo);
    if (a) out.push({ relleno: r, huecos: a.huecos, local: a.local });
  }
  out.sort((a, b) => b.local - a.local);
  // Poda conservando variedad de familias
  const poda = ctx.podaPagina ?? 12;
  const elegidas: OpcionPagina[] = [];
  const porFamilia = new Map<string, number>();
  for (const o of out) {
    const n = porFamilia.get(o.relleno.familia) ?? 0;
    if (n >= 4) continue;
    porFamilia.set(o.relleno.familia, n + 1);
    elegidas.push(o);
    if (elegidas.length >= poda) break;
  }
  return elegidas;
}

function asignarRoles(hs: HuecoEvaluado[], jerarquiaClara: boolean): Rol[] {
  if (hs.length === 1) return ['protagonista'];
  const areas = hs.map((h) => area(h.rect));
  const max = Math.max(...areas);
  return areas.map((a) => (a === max && jerarquiaClara ? 'protagonista' : a < max * 0.35 ? 'detalle' : 'apoyo'));
}

interface Fijos {
  color: number;
  similares: number;
}

function construirDiseno(
  ctx: ContextoComposicion,
  esquemaId: string,
  familia: string,
  hs: HuecoEvaluado[],
  conPaginaVacia: boolean,
  fijos: Fijos,
): DisenoPliego {
  const f = ctx.formato;
  const lectura = ordenLectura(
    f,
    hs.map((h) => h.rect),
  );
  const ordenados = lectura.map((i) => hs[i]!);
  const desglose: Desglose = {
    jerarquia: puntJerarquia(ordenados, f.anchoPagina * f.alto),
    recorte: puntRecorte(ordenados),
    caras: puntCaras(ordenados),
    cronologia: puntCronologia(
      ordenados.map((h) => h.foto),
      ctx.indiceOrden,
    ),
    color: fijos.color,
    equilibrio: puntEquilibrio(f, ordenados, conPaginaVacia, OCUPACION[ctx.estilo.nombre]),
    resolucion: puntResolucion(ordenados),
    similares: fijos.similares,
    alineacion: puntAlineacion(f, ctx.estilo, ordenados),
  };
  let total = totalPonderado(desglose, ctx.pesos);
  const avisos: Aviso[] = ordenados.flatMap((h) => h.avisos);
  // Penalización severa por caras cortadas o en el pliegue
  // Una cara en el pliegue es inaceptable al imprimir; una cara cortada, muy grave
  const enPliegue = avisos.filter((a) => a.tipo === 'cara-pliegue').length;
  const cortadas = avisos.filter((a) => a.tipo === 'cara-cortada').length;
  total *= Math.pow(0.5, enPliegue) * Math.pow(0.78, cortadas);
  if (ctx.familiaPreferida && ctx.familiaPreferida === familia) total += 0.03;
  // Al llenar páginas, una página en blanco es el último recurso (mejor la doble página)
  if (ctx.estilo.rellenar && conPaginaVacia) total *= 0.7;
  // En el estilo a sangre, la foto encajada es un último recurso
  if (ctx.estilo.nombre === 'sangre' && familia.includes('encajada')) total *= 0.8;
  const roles = asignarRoles(ordenados, desglose.jerarquia >= 0.5);
  const huecos: HuecoMaquetado[] = ordenados.map((h, i) => ({
    id: `h${i}`,
    rect: h.rect,
    rectSangre: h.rectSangre,
    fotoId: h.foto.id,
    encuadre: h.encuadre,
    rol: roles[i]!,
    sangre: h.sangre,
  }));
  const mayor = ordenados.reduce((a, b) => (area(b.rect) > area(a.rect) ? b : a));
  return {
    esquemaId,
    familia,
    huecos,
    desglose,
    total,
    avisos,
    ladoProtagonista: paginaDe(f, mayor.rect),
    densidad: hs.length,
  };
}

function caja(hs: HuecoEvaluado[]) {
  const x = Math.min(...hs.map((h) => h.rect.x));
  const y = Math.min(...hs.map((h) => h.rect.y));
  const x2 = Math.max(...hs.map((h) => h.rect.x + h.rect.w));
  const y2 = Math.max(...hs.map((h) => h.rect.y + h.rect.h));
  return { x, y, w: x2 - x, h: y2 - y };
}

function escalarBloque(hs: HuecoEvaluado[], k: number, cx: number, cyDestino: number, cyOrigen: number): HuecoEvaluado[] {
  return hs.map((h) => {
    const r = {
      x: cx + (h.rect.x - cx) * k,
      y: cyDestino + (h.rect.y - cyOrigen) * k,
      w: h.rect.w * k,
      h: h.rect.h * k,
    };
    return { ...h, rect: r, rectSangre: r, ppp: h.ppp / k };
  });
}

/**
 * Armoniza las dos páginas: si los bloques de fotos flotan con alturas parecidas,
 * los iguala en altura y los centra en la misma línea (lectura limpia del pliego).
 */
function armonizar(ctx: ContextoComposicion, izq: HuecoEvaluado[], der: HuecoEvaluado[]): [HuecoEvaluado[], HuecoEvaluado[]] | null {
  if (!izq.length || !der.length) return null;
  if ([...izq, ...der].some((h) => h.sangre)) return null;
  const f = ctx.formato;
  const e = ctx.estilo;
  const ci = cajaContenido(f, e, 0);
  const cd = cajaContenido(f, e, 1);
  const bi = caja(izq);
  const bd = caja(der);
  const [menor, mayor] = bi.h <= bd.h ? [bi, bd] : [bd, bi];
  if (menor.h / mayor.h < 0.6 || mayor.h - menor.h < 1) return null;
  // Intenta crecer el menor hasta la altura del mayor; si no cabe, reduce el mayor.
  const cajaMenor = menor === bi ? ci : cd;
  const kCrecer = mayor.h / menor.h;
  let objetivo: number;
  if (menor.w * kCrecer <= cajaMenor.w + 0.01) objetivo = mayor.h;
  else objetivo = Math.min(mayor.h, (cajaMenor.w / menor.w) * menor.h);
  const cy = ci.y + ci.h / 2;
  const ajusta = (hs: HuecoEvaluado[], b: { x: number; y: number; w: number; h: number }, c: typeof ci) => {
    const k = objetivo / b.h;
    if (k < 0.75 || k > 1.34) return null;
    const cx = b.x + b.w / 2;
    // Mantiene el bloque dentro de su caja horizontalmente
    const nuevoW = b.w * k;
    const cxSeguro = Math.min(c.x + c.w - nuevoW / 2, Math.max(c.x + nuevoW / 2, cx));
    const dx = cxSeguro - cx;
    return escalarBloque(hs, k, cx, cy - (b.h * k) / 2, b.y).map((h) => {
      const r = { ...h.rect, x: h.rect.x + dx };
      return { ...h, rect: r, rectSangre: r };
    });
  };
  const ni = ajusta(izq, bi, ci);
  const nd = ajusta(der, bd, cd);
  if (!ni || !nd) return null;
  return [ni, nd];
}

function nombreFamilia(a: Relleno, b: Relleno): string {
  return `${a.familia}+${b.familia}`;
}

/** Devuelve las mejores alternativas para un pliego con estas fotos (mejor primero). */
export function componerPliego(fotosEntrada: FotoMotor[], ctx: ContextoComposicion): DisenoPliego[] {
  const fotos = [...fotosEntrada].sort((a, b) => (ctx.indiceOrden.get(a.id) ?? 0) - (ctx.indiceOrden.get(b.id) ?? 0));
  const k = fotos.length;
  if (k === 0) return [];
  const e = ctx.estilo;
  const fijos: Fijos = { color: puntColor(fotos), similares: puntSimilares(fotos) };
  const disenos: DisenoPliego[] = [];

  // Repartos entre páginas: contiguos + protagonista sola en una página
  const repartos: [FotoMotor[], FotoMotor[]][] = [];
  const maxPagina = 5;
  for (let j = 0; j <= k; j++) {
    const izq = fotos.slice(0, j);
    const der = fotos.slice(j);
    if (izq.length > maxPagina || der.length > maxPagina) continue;
    const hayVacia = izq.length === 0 || der.length === 0;
    // Página vacía: solo con 1–2 fotos; con 1 foto se admite siempre (no hay alternativa sin doble página).
    if (hayVacia && (k > 2 || (k === 2 && !e.permitirPaginaVacia))) continue;
    repartos.push([izq, der]);
  }
  if (k >= 3 && k - 1 <= maxPagina) {
    const heroe = fotos.reduce((a, b) => (importancia(b) > importancia(a) ? b : a));
    const resto = fotos.filter((x) => x !== heroe);
    const idx = fotos.indexOf(heroe);
    if (idx !== 0) repartos.push([[heroe], resto]);
    if (idx !== k - 1) repartos.push([resto, [heroe]]);
  }

  for (const [izq, der] of repartos) {
    const oi = opcionesPagina(ctx, izq, 0);
    const od = opcionesPagina(ctx, der, 1);
    for (const a of oi) {
      for (const b of od) {
        const vacia = !!(a.relleno.vacia || b.relleno.vacia);
        const id = `${a.relleno.id}|${b.relleno.id}`;
        const fam = nombreFamilia(a.relleno, b.relleno);
        disenos.push(construirDiseno(ctx, id, fam, [...a.huecos, ...b.huecos], vacia, fijos));
        const arm = armonizar(ctx, a.huecos, b.huecos);
        if (arm) disenos.push(construirDiseno(ctx, `${id}|arm`, fam, [...arm[0], ...arm[1]], vacia, fijos));
      }
    }
  }

  // Esquemas que cruzan el pliego
  for (const x of esquemasCruzados(ctx.formato, e, k, fotos.map((p) => p.ancho / p.alto))) {
    const a = asignarHuecos(ctx, x.huecos, fotos, false);
    if (a) disenos.push(construirDiseno(ctx, x.id, x.familia, a.huecos, false, fijos));
  }

  if (!ctx.relajado) {
    // Sin diseños, o todos con caras en el pliegue o cortadas: se admite más recorte
    const graves = (d: DisenoPliego) => d.avisos.some((a) => a.tipo === 'cara-cortada' || a.tipo === 'cara-pliegue');
    if (!disenos.length) return componerPliego(fotosEntrada, { ...ctx, relajado: true });
    if (disenos.every(graves)) disenos.push(...componerPliego(fotosEntrada, { ...ctx, relajado: true, alternativas: ctx.alternativas }));
  }
  return elegirDiversas(disenos, ctx.alternativas);
}

/** Las mejores alternativas evitando repetir familia más de dos veces. */
export function elegirDiversas(disenos: DisenoPliego[], n: number): DisenoPliego[] {
  const orden = [...disenos].sort((a, b) => b.total - a.total);
  const res: DisenoPliego[] = [];
  const vistos = new Set<string>();
  const porFamilia = new Map<string, number>();
  for (const d of orden) {
    if (vistos.has(d.esquemaId)) continue;
    const c = porFamilia.get(d.familia) ?? 0;
    if (c >= 2) continue;
    vistos.add(d.esquemaId);
    porFamilia.set(d.familia, c + 1);
    res.push(d);
    if (res.length >= n) break;
  }
  // Si la diversidad deja pocas, rellena con las siguientes mejores
  if (res.length < n) {
    for (const d of orden) {
      if (res.length >= n) break;
      if (!vistos.has(d.esquemaId)) {
        vistos.add(d.esquemaId);
        res.push(d);
      }
    }
  }
  return res.sort((a, b) => b.total - a.total);
}
