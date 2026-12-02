import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { componerArbol, formasArbol } from './arboles';
import { calcularEncuadre } from './encuadre';
import { componerPliego } from './componer';
import { FORMATO_PRUEBA, estiloBase, PESOS_POR_DEFECTO } from './config';
import { anchoPliego, area, interseccion, cruzaPliegue, ordenLectura } from './geometria';
import { maquetarAlbum, ordenarFotos } from './motor';
import { paginar, repartirPliegos } from './paginacion';
import { seleccionar } from './seleccion';
import { sesionSintetica } from './pruebas/fixtures';
import type { DisenoPliego, Formato, FotoMotor, NombreEstilo } from './tipos';

const F = FORMATO_PRUEBA;
const cerca = (a: number, b: number, tol = 0.05) => Math.abs(a - b) <= tol;

function ctxDe(fotos: FotoMotor[], estilo: NombreEstilo = 'clasico', formato: Formato = F) {
  return {
    formato,
    estilo: estiloBase(estilo, formato),
    pesos: PESOS_POR_DEFECTO,
    indiceOrden: new Map(ordenarFotos(fotos).map((f, i) => [f.id, i] as const)),
    alternativas: 8,
  };
}

function comprobarDiseno(d: DisenoPliego, fotos: FotoMotor[], formato: Formato = F) {
  // Cada foto exactamente una vez
  expect(d.huecos.map((h) => h.fotoId).sort()).toEqual(fotos.map((f) => f.id).sort());
  for (const h of d.huecos) {
    // Dentro del pliego
    expect(h.rect.x).toBeGreaterThanOrEqual(-0.01);
    expect(h.rect.y).toBeGreaterThanOrEqual(-0.01);
    expect(h.rect.x + h.rect.w).toBeLessThanOrEqual(anchoPliego(formato) + 0.01);
    expect(h.rect.y + h.rect.h).toBeLessThanOrEqual(formato.alto + 0.01);
    // Encuadre válido
    expect(h.encuadre.x).toBeGreaterThanOrEqual(-1e-6);
    expect(h.encuadre.y).toBeGreaterThanOrEqual(-1e-6);
    expect(h.encuadre.x + h.encuadre.w).toBeLessThanOrEqual(1 + 1e-6);
    expect(h.encuadre.y + h.encuadre.h).toBeLessThanOrEqual(1 + 1e-6);
    // Solo la doble página y la panorámica cruzan el pliego
    if (cruzaPliegue(formato, h.rect)) expect(['doble', 'panoramica']).toContain(d.familia);
  }
  // Sin solapes entre huecos
  for (let i = 0; i < d.huecos.length; i++)
    for (let j = i + 1; j < d.huecos.length; j++) {
      const x = interseccion(d.huecos[i]!.rect, d.huecos[j]!.rect);
      expect(x ? area(x) : 0).toBeLessThan(0.5);
    }
}

describe('árboles guillotina', () => {
  it('enumera los números de Schröder', () => {
    expect([1, 2, 3, 4, 5].map((n) => formasArbol(n).length)).toEqual([1, 2, 6, 22, 90]);
  });

  it('el modo exacto respeta la proporción de cada foto y la separación', () => {
    const props = [1.5, 0.667, 1.5, 0.75];
    const caja = { x: 10, y: 10, w: 280, h: 280 };
    for (const a of formasArbol(4)) {
      const c = componerArbol(a, props, caja, 4, 'exacto');
      if (!c) continue;
      c.rects.forEach((r, i) => expect(cerca(r.w / r.h, props[i]!, 0.01)).toBe(true));
      for (const r of c.rects) {
        expect(r.x).toBeGreaterThanOrEqual(caja.x - 0.01);
        expect(r.x + r.w).toBeLessThanOrEqual(caja.x + caja.w + 0.01);
      }
    }
  });

  it('el modo llenar ocupa la caja completa', () => {
    const caja = { x: 0, y: 0, w: 300, h: 300 };
    const c = componerArbol(formasArbol(3)[0]!, [1.5, 1.5, 0.66], caja, 3, 'llenar');
    expect(c).not.toBeNull();
    const ancho = Math.max(...c!.rects.map((r) => r.x + r.w)) - Math.min(...c!.rects.map((r) => r.x));
    const alto = Math.max(...c!.rects.map((r) => r.y + r.h)) - Math.min(...c!.rects.map((r) => r.y));
    expect(cerca(ancho, 300, 0.5)).toBe(true);
    expect(cerca(alto, 300, 0.5)).toBe(true);
  });
});

describe('reencuadre', () => {
  it('mantiene la cara dentro al recortar una horizontal en un hueco vertical', () => {
    const foto: FotoMotor = {
      id: 'a', nombre: 'a', ancho: 6000, alto: 4000, fecha: 0, valoracion: 0,
      caras: [{ x: 0.78, y: 0.2, w: 0.08, h: 0.12, confianza: 0.95 }],
    };
    const e = calcularEncuadre(foto, 2 / 3);
    expect(e.x).toBeLessThanOrEqual(0.78);
    expect(e.x + e.w).toBeGreaterThanOrEqual(0.86);
  });

  it('sin caras ni interés, centra', () => {
    const foto: FotoMotor = { id: 'a', nombre: 'a', ancho: 6000, alto: 4000, fecha: 0, valoracion: 0, caras: [] };
    const e = calcularEncuadre(foto, 1);
    expect(cerca(e.x + e.w / 2, 0.5, 0.01)).toBe(true);
  });
});

describe('orden de lectura', () => {
  it('página izquierda antes que derecha y filas de arriba abajo', () => {
    const rects = [
      { x: 320, y: 10, w: 100, h: 100 },
      { x: 10, y: 150, w: 100, h: 100 },
      { x: 10, y: 10, w: 100, h: 100 },
    ];
    expect(ordenLectura(F, rects)).toEqual([2, 1, 0]);
  });
});

describe('paginación', () => {
  it('reparte en exactamente N pliegos contiguos', () => {
    const fotos = ordenarFotos(sesionSintetica({ n: 120, semilla: 3 }));
    const cortes = paginar(fotos, 30, { min: 1, max: 8 });
    expect(cortes.length).toBe(30);
    expect(cortes[0]![0]).toBe(0);
    expect(cortes[cortes.length - 1]![1]).toBe(120);
    for (let i = 1; i < cortes.length; i++) expect(cortes[i]![0]).toBe(cortes[i - 1]![1]);
    for (const [a, b] of cortes) expect(b - a).toBeGreaterThanOrEqual(1);
  });

  it('reparte pliegos entre capítulos respetando los fijados', () => {
    expect(repartirPliegos(20, [100, 50, 50], [undefined, 4, undefined])).toEqual([11, 4, 5]);
    expect(repartirPliegos(10, [30, 30], [undefined, undefined]).reduce((a, b) => a + b)).toBe(10);
  });
});

describe('selección automática', () => {
  it('elige el número objetivo, sin rechazadas y quitando ráfagas', () => {
    const fotos = ordenarFotos(sesionSintetica({ n: 200, semilla: 5, rafagas: 0.4 }));
    fotos[3]!.valoracion = -1;
    const sel = seleccionar(fotos, 90);
    expect(sel.elegidas.length).toBe(90);
    expect(sel.elegidas.find((f) => f.id === fotos[3]!.id)).toBeUndefined();
    expect(sel.elegidas.length + sel.descartadas.length).toBe(200);
  });
});

describe('composición de pliegos', () => {
  for (const estilo of ['clasico', 'sangre', 'aire'] as const) {
    it(`genera diseños válidos de 1 a 8 fotos (estilo ${estilo})`, () => {
      const todas = sesionSintetica({ n: 40, semilla: 11 });
      for (let k = 1; k <= 8; k++) {
        const fotos = todas.slice(k * 2, k * 2 + k);
        const alts = componerPliego(fotos, ctxDe(todas, estilo));
        expect(alts.length).toBeGreaterThan(0);
        for (const d of alts) comprobarDiseno(d, fotos);
        // Ordenadas de mejor a peor
        for (let i = 1; i < alts.length; i++) expect(alts[i - 1]!.total).toBeGreaterThanOrEqual(alts[i]!.total - 1e-9);
      }
    });
  }

  it('ofrece varias alternativas distintas', () => {
    const todas = sesionSintetica({ n: 20, semilla: 2 });
    const alts = componerPliego(todas.slice(0, 4), ctxDe(todas));
    expect(alts.length).toBeGreaterThanOrEqual(6);
    expect(new Set(alts.map((a) => a.esquemaId)).size).toBe(alts.length);
  });

  it('nunca deja caras cortadas cuando la foto encaja sin recorte', () => {
    const todas = sesionSintetica({ n: 60, semilla: 9, conCaras: 1 });
    for (let i = 0; i < 50; i += 3) {
      const fotos = todas.slice(i, i + 3);
      const mejor = componerPliego(fotos, ctxDe(todas))[0]!;
      expect(mejor.avisos.filter((a) => a.tipo === 'cara-cortada').length).toBe(0);
    }
  });

  it('una sola foto apaisada con caras lejos del centro puede ir a doble página', () => {
    const foto: FotoMotor = {
      id: 'pano', nombre: 'pano', ancho: 9000, alto: 4500, fecha: 0, valoracion: 5, favorita: true,
      caras: [{ x: 0.15, y: 0.3, w: 0.06, h: 0.12, confianza: 0.95 }],
    };
    const alts = componerPliego([foto], ctxDe([foto], 'sangre'));
    expect(alts.some((a) => a.familia === 'doble')).toBe(true);
  });

  it('penaliza la doble página si hay una cara en el pliegue', () => {
    const foto: FotoMotor = {
      id: 'c', nombre: 'c', ancho: 9000, alto: 4500, fecha: 0, valoracion: 5,
      caras: [{ x: 0.47, y: 0.3, w: 0.06, h: 0.12, confianza: 0.95 }],
    };
    const alts = componerPliego([foto], ctxDe([foto], 'sangre'));
    const doble = alts.find((a) => a.familia === 'doble');
    expect(alts[0]!.familia).not.toBe('doble');
    if (doble) expect(doble.avisos.some((a) => a.tipo === 'cara-pliegue')).toBe(true);
  });
});

describe('álbum completo', () => {
  it('coloca todas las fotos una sola vez en N pliegos', () => {
    const fotos = sesionSintetica({ n: 150, semilla: 21 });
    const r = maquetarAlbum({ fotos, formato: F, estilo: estiloBase('clasico', F), pliegos: 40 });
    expect(r.pliegos.length).toBe(40);
    const ids = r.pliegos.flatMap((p) => p.diseno.huecos.map((h) => h.fotoId));
    expect(ids.length).toBe(150);
    expect(new Set(ids).size).toBe(150);
    expect(r.metricas.carasEnRiesgo).toBeLessThanOrEqual(2);
  });

  it('es determinista', () => {
    const fotos = sesionSintetica({ n: 60, semilla: 4 });
    const a = maquetarAlbum({ fotos, formato: F, estilo: estiloBase('aire', F), pliegos: 18 });
    const b = maquetarAlbum({ fotos, formato: F, estilo: estiloBase('aire', F), pliegos: 18 });
    expect(a.pliegos.map((p) => p.diseno.esquemaId)).toEqual(b.pliegos.map((p) => p.diseno.esquemaId));
  });

  it('respeta los pliegos bloqueados y reparte el resto', () => {
    const fotos = sesionSintetica({ n: 80, semilla: 8 });
    const base = maquetarAlbum({ fotos, formato: F, estilo: estiloBase('clasico', F), pliegos: 20 });
    const fijo = base.pliegos[5]!;
    const r = maquetarAlbum({
      fotos,
      formato: F,
      estilo: estiloBase('clasico', F),
      pliegos: 20,
      bloqueados: [{ indice: 5, pliego: fijo }],
      semilla: 99,
    });
    expect(r.pliegos.length).toBe(20);
    expect(r.pliegos[5]!.id).toBe(fijo.id);
    expect(r.pliegos[5]!.diseno.esquemaId).toBe(fijo.diseno.esquemaId);
    const ids = r.pliegos.flatMap((p) => p.diseno.huecos.map((h) => h.fotoId));
    expect(new Set(ids).size).toBe(80);
  });

  it('modo selección usa el número de fotos objetivo', () => {
    const fotos = sesionSintetica({ n: 200, semilla: 6 });
    const r = maquetarAlbum({ fotos, formato: F, estilo: estiloBase('clasico', F), pliegos: 25, modo: 'seleccion', fotosObjetivo: 80 });
    expect(r.metricas.fotosColocadas).toBe(80);
    expect(r.descartadas.length).toBe(120);
  });

  it('capítulos: cada pliego contiene fotos de un solo capítulo', () => {
    const fotos = sesionSintetica({ n: 90, semilla: 12 }).map((f, i) => ({ ...f, capituloId: i < 30 ? 'prep' : i < 60 ? 'cere' : 'fiesta' }));
    const r = maquetarAlbum({
      fotos,
      formato: F,
      estilo: estiloBase('clasico', F),
      pliegos: 24,
      capitulos: [
        { id: 'prep', nombre: 'Preparativos' },
        { id: 'cere', nombre: 'Ceremonia', pliegos: 10 },
        { id: 'fiesta', nombre: 'Fiesta' },
      ],
    });
    expect(r.pliegos.length).toBe(24);
    expect(r.pliegos.filter((p) => p.capituloId === 'cere').length).toBe(10);
    const capDe = new Map(fotos.map((f) => [f.id, f.capituloId]));
    for (const p of r.pliegos) for (const h of p.diseno.huecos) expect(capDe.get(h.fotoId)).toBe(p.capituloId);
  });

  it('formato apaisado también genera diseños válidos', () => {
    const fmt: Formato = { anchoPagina: 300, alto: 200, sangrado: 3, zonaSegura: 8, zonaPliegue: 10 };
    const fotos = sesionSintetica({ n: 60, semilla: 31 });
    const r = maquetarAlbum({ fotos, formato: fmt, estilo: estiloBase('clasico', fmt), pliegos: 20 });
    for (const p of r.pliegos) comprobarDiseno(p.diseno, fotos.filter((f) => p.fotos.includes(f.id)), fmt);
  });
});

describe('propiedades', () => {
  it('para cualquier conjunto de fotos el diseño es válido', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            prop: fc.constantFrom(0.667, 0.75, 1, 1.333, 1.5, 1.778, 2.5),
            caras: fc.integer({ min: 0, max: 3 }),
          }),
          { minLength: 1, maxLength: 7 },
        ),
        fc.constantFrom<NombreEstilo>('clasico', 'sangre', 'aire'),
        (specs, estilo) => {
          const fotos: FotoMotor[] = specs.map((s, i) => ({
            id: `p${i}`,
            nombre: `p${i}`,
            ancho: s.prop >= 1 ? 6000 : Math.round(6000 * s.prop),
            alto: s.prop >= 1 ? Math.round(6000 / s.prop) : 6000,
            fecha: i * 1000,
            valoracion: 3,
            caras: Array.from({ length: s.caras }, (_, c) => ({ x: 0.2 + c * 0.2, y: 0.25, w: 0.08, h: 0.1, confianza: 0.9 })),
          }));
          const alts = componerPliego(fotos, ctxDe(fotos, estilo));
          expect(alts.length).toBeGreaterThan(0);
          for (const d of alts) comprobarDiseno(d, fotos);
        },
      ),
      { numRuns: 60 },
    );
  });
});
