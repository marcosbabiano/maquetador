/**
 * Reencuadre automático: dada una foto y la proporción de su hueco, coloca la
 * ventana de recorte para conservar caras y zona de interés.
 */
import type { Caja, Encuadre, FotoMotor } from './tipos';

interface Tramo {
  a: number;
  b: number;
  peso: number;
}

function contenido(t: Tramo, o: number, L: number): number {
  const ini = Math.max(t.a, o);
  const fin = Math.min(t.b, o + L);
  const len = t.b - t.a;
  if (len <= 0) return 1;
  return Math.max(0, fin - ini) / len;
}

/** Mejor desplazamiento de una ventana de longitud L en [0,1] para conservar los tramos. */
export function mejorDesplazamiento(tramos: Tramo[], L: number, preferido: number): number {
  const max = 1 - L;
  if (max <= 1e-6) return 0;
  const clamp = (v: number) => Math.min(max, Math.max(0, v));
  const candidatos = new Set<number>([0, max, clamp(preferido - L / 2)]);
  for (const t of tramos) {
    candidatos.add(clamp(t.a));
    candidatos.add(clamp(t.b - L));
    candidatos.add(clamp((t.a + t.b) / 2 - L / 2));
    // Margen de respiración alrededor de la cara
    const aire = (t.b - t.a) * 0.35;
    candidatos.add(clamp(t.a - aire));
    candidatos.add(clamp(t.b + aire - L));
  }
  let mejor = clamp(preferido - L / 2);
  let mejorValor = -Infinity;
  for (const o of candidatos) {
    let v = 0;
    for (const t of tramos) {
      const c = contenido(t, o, L);
      // Una cara a medias es peor que ninguna: penalización cúbica.
      v += t.peso * (c >= 0.999 ? 1 : c * c * c - 0.6 * (c > 0 ? 1 : 0));
      // Respiración: distancia de la cara al borde de la ventana
      if (c >= 0.999) {
        const holgura = Math.min(t.a - o, o + L - t.b) / L;
        v += t.peso * 0.15 * Math.min(1, holgura / 0.08);
      }
    }
    // Preferencia suave por el centro preferido
    v -= 0.05 * Math.abs(o + L / 2 - preferido);
    if (v > mejorValor + 1e-9) {
      mejorValor = v;
      mejor = o;
    }
  }
  return mejor;
}

export function unionCajas(cajas: Caja[]): Caja | null {
  if (!cajas.length) return null;
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  for (const c of cajas) {
    x1 = Math.min(x1, c.x);
    y1 = Math.min(y1, c.y);
    x2 = Math.max(x2, c.x + c.w);
    y2 = Math.max(y2, c.y + c.h);
  }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

/** Caras relevantes: descarta caras diminutas de fondo frente a las principales. */
export function carasRelevantes(foto: FotoMotor): Caja[] {
  if (!foto.caras.length) return [];
  const areas = foto.caras.map((c) => c.w * c.h);
  const maxA = Math.max(...areas);
  return foto.caras.filter((c, i) => areas[i]! >= maxA * 0.12 && c.confianza >= 0.6);
}

export function calcularEncuadre(foto: FotoMotor, proporcionHueco: number): Encuadre {
  const pf = foto.ancho / foto.alto;
  const caras = carasRelevantes(foto);
  const interes = foto.interes ?? null;
  const union = unionCajas(caras);
  if (Math.abs(proporcionHueco - pf) / pf < 0.002) return { x: 0, y: 0, w: 1, h: 1 };
  if (proporcionHueco > pf) {
    // Hueco más apaisado: recorte vertical.
    const L = pf / proporcionHueco;
    const tramos: Tramo[] = caras.map((c) => ({ a: c.y, b: c.y + c.h, peso: 3 + 20 * c.w * c.h }));
    if (interes) tramos.push({ a: interes.y, b: interes.y + interes.h, peso: 0.8 });
    // Sin caras, ligeramente por encima del centro (cabezas y horizontes).
    const pref = union ? union.y + union.h * 0.45 : interes ? interes.y + interes.h / 2 : 0.45;
    const o = mejorDesplazamiento(tramos, L, pref);
    return { x: 0, y: o, w: 1, h: L };
  }
  const L = proporcionHueco / pf;
  const tramos: Tramo[] = caras.map((c) => ({ a: c.x, b: c.x + c.w, peso: 3 + 20 * c.w * c.h }));
  if (interes) tramos.push({ a: interes.x, b: interes.x + interes.w, peso: 0.8 });
  const pref = union ? union.x + union.w / 2 : interes ? interes.x + interes.w / 2 : 0.5;
  const o = mejorDesplazamiento(tramos, L, pref);
  return { x: o, y: 0, w: L, h: 1 };
}

/** Fracción de la foto que se pierde con el encuadre. */
export function perdidaRecorte(e: Encuadre): number {
  return 1 - e.w * e.h;
}
