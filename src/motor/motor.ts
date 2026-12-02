/**
 * Orquestador del motor: orden → selección → capítulos → reparto → composición
 * → refinado de cortes → ritmo global.
 */
import { componerPliego, type ContextoComposicion } from './componer';
import { PESOS_POR_DEFECTO } from './config';
import { crearAzar } from './azar';
import { paginar, repartirPliegos } from './paginacion';
import { elegirSecuencia, penalizacionRitmo } from './secuencia';
import { seleccionar } from './seleccion';
import type { DisenoPliego, EntradaAlbum, FotoMotor, MetricasAlbum, Pesos, PliegoMaquetado, ResultadoAlbum } from './tipos';

const colador = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

export function ordenarFotos(fotos: FotoMotor[], criterio: 'fecha' | 'nombre' = 'fecha'): FotoMotor[] {
  return [...fotos].sort((a, b) => {
    if (criterio === 'fecha') {
      if (a.fecha != null && b.fecha != null && a.fecha !== b.fecha) return a.fecha - b.fecha;
      if (a.fecha != null && b.fecha == null) return -1;
      if (a.fecha == null && b.fecha != null) return 1;
    }
    return colador.compare(a.nombre, b.nombre);
  });
}

export function pesosCompletos(p?: Partial<Pesos>): Pesos {
  return { ...PESOS_POR_DEFECTO, ...(p ?? {}) };
}

let contadorId = 0;
function nuevoId(): string {
  contadorId = (contadorId + 1) % 1e9;
  return `pl-${Date.now().toString(36)}-${contadorId.toString(36)}`;
}

function sumaTotales(ds: (DisenoPliego | undefined)[]): number {
  return ds.reduce((s, d) => s + (d?.total ?? 0), 0);
}

/**
 * Mueve fotos entre pliegos vecinos si la suma de puntuaciones mejora.
 * Solo afecta a pliegos libres consecutivos del mismo capítulo.
 */
function refinarCortes(grupos: FotoMotor[][], ctx: ContextoComposicion, min: number, max: number, pasadas = 2): FotoMotor[][] {
  const ctxRapido: ContextoComposicion = { ...ctx, alternativas: 1, podaPagina: 6 };
  const mejor = new Map<FotoMotor[], DisenoPliego | undefined>();
  const best = (g: FotoMotor[]) => {
    if (!mejor.has(g)) mejor.set(g, componerPliego(g, ctxRapido)[0]);
    return mejor.get(g);
  };
  const res = grupos.map((g) => [...g]);
  for (let p = 0; p < pasadas; p++) {
    let cambios = 0;
    for (let s = 0; s + 1 < res.length; s++) {
      const a = res[s]!;
      const b = res[s + 1]!;
      const actual = sumaTotales([best(a), best(b)]);
      const intentos: [FotoMotor[], FotoMotor[]][] = [];
      if (a.length > min && b.length < max) intentos.push([a.slice(0, -1), [a[a.length - 1]!, ...b]]);
      if (b.length > min && a.length < max) intentos.push([[...a, b[0]!], b.slice(1)]);
      let elegido: [FotoMotor[], FotoMotor[]] | null = null;
      let valor = actual + 0.01;
      for (const [na, nb] of intentos) {
        const v = sumaTotales([best(na), best(nb)]);
        if (v > valor) {
          valor = v;
          elegido = [na, nb];
        }
      }
      if (elegido) {
        res[s] = elegido[0];
        res[s + 1] = elegido[1];
        cambios++;
      }
    }
    if (!cambios) break;
  }
  return res;
}

export function maquetarAlbum(entrada: EntradaAlbum): ResultadoAlbum {
  const t0 = performance.now();
  const pesos = pesosCompletos(entrada.pesos);
  const avisos: string[] = [];
  const estilo = entrada.estilo;
  const K = entrada.alternativasPorPliego ?? 8;

  let fotos = ordenarFotos(entrada.fotos, entrada.orden ?? 'fecha');
  const bloqueados = [...(entrada.bloqueados ?? [])].sort((a, b) => a.indice - b.indice);
  const fotosBloqueadas = new Set(bloqueados.flatMap((b) => b.pliego.fotos));
  const indiceOrden = new Map(fotos.map((f, i) => [f.id, i] as const));
  fotos = fotos.filter((f) => !fotosBloqueadas.has(f.id));

  let descartadas: string[] = [];
  const pliegosLibres = Math.max(0, entrada.pliegos - bloqueados.length);
  if (entrada.modo === 'seleccion') {
    const objetivo = Math.max(pliegosLibres, entrada.fotosObjetivo ?? Math.round(pliegosLibres * 3.5));
    const sel = seleccionar(fotos, objetivo);
    fotos = sel.elegidas;
    descartadas = sel.descartadas.map((f) => f.id);
  } else {
    const rechazadas = fotos.filter((f) => f.valoracion < 0);
    if (rechazadas.length) avisos.push(`${rechazadas.length} fotos marcadas como rechazadas en Lightroom se han incluido igualmente (modo «todas»).`);
  }

  const ctx: ContextoComposicion = { formato: entrada.formato, estilo, pesos, indiceOrden, alternativas: K };

  // Capítulos en orden
  const capDef = entrada.capitulos?.length ? entrada.capitulos : [{ id: 'general', nombre: 'General' }];
  const idsCap = capDef.map((c) => c.id);
  const fotosCap = capDef.map((c) => fotos.filter((f) => (f.capituloId && idsCap.includes(f.capituloId) ? f.capituloId : idsCap[0]) === c.id));
  const bloqPorCap = capDef.map((c) => bloqueados.filter((b) => b.pliego.capituloId === c.id));
  const totalesCap = repartirPliegos(
    entrada.pliegos,
    capDef.map((_, i) => fotosCap[i]!.length + bloqPorCap[i]!.length),
    capDef.map((c) => c.pliegos),
  );

  const resultado: PliegoMaquetado[] = [];
  const min = estilo.minFotosPliego;
  let max = estilo.maxFotosPliego;
  capDef.forEach((cap, ci) => {
    const fs = fotosCap[ci]!;
    const bl = bloqPorCap[ci]!;
    const libres = Math.max(0, totalesCap[ci]! - bl.length);
    if (fs.length && libres === 0) {
      avisos.push(`El capítulo «${cap.nombre}» no tiene pliegos libres para ${fs.length} fotos.`);
    }
    if (libres > 0 && fs.length > libres * max) {
      const nuevoMax = Math.ceil(fs.length / libres);
      avisos.push(`«${cap.nombre}»: ${fs.length} fotos en ${libres} pliegos obliga a ${nuevoMax} fotos por pliego.`);
      max = Math.min(10, nuevoMax);
    }
    if (libres > fs.length && fs.length > 0) {
      avisos.push(`«${cap.nombre}»: solo hay ${fs.length} fotos para ${libres} pliegos; se usarán ${fs.length}.`);
    }
    const cortes = libres > 0 && fs.length ? paginar(fs, libres, { min, max, rellenar: estilo.rellenar }) : [];
    let grupos = cortes.map(([a, b]) => fs.slice(a, b));
    grupos = refinarCortes(grupos, ctx, min, max);
    const libresMaquetados: PliegoMaquetado[] = grupos.map((g) => {
      const alts = componerPliego(g, ctx);
      return {
        id: nuevoId(),
        capituloId: cap.id,
        fotos: g.map((f) => f.id),
        diseno: alts[0]!,
        alternativas: alts,
        bloqueado: false,
      };
    });
    // Inserta los bloqueados en su posición relativa dentro del capítulo
    const inicioCap = resultado.length;
    const lista = [...libresMaquetados];
    for (const b of bl) {
      const rel = Math.max(0, Math.min(lista.length, b.indice - inicioCap));
      lista.splice(rel, 0, { ...b.pliego, bloqueado: true });
    }
    resultado.push(...lista);
  });

  // Ritmo global (los bloqueados tienen una sola opción)
  const opciones = resultado.map((p) => (p.bloqueado ? [p.diseno] : p.alternativas.length ? p.alternativas : [p.diseno]));
  const azar = crearAzar(entrada.semilla ?? 0);
  const ruido = entrada.semilla ? opciones.map((o) => o.map(() => (azar() - 0.5) * 0.06)) : null;
  const eleccion = elegirSecuencia(opciones, pesos.ritmo, ruido ? (s, k) => ruido[s]![k]! : undefined);
  resultado.forEach((p, i) => {
    if (p.bloqueado) return;
    const k = eleccion[i]!;
    const elegido = opciones[i]![k]!;
    p.diseno = elegido;
    // La elegida pasa a ser la primera alternativa
    p.alternativas = [elegido, ...p.alternativas.filter((a) => a !== elegido)];
  });

  return { pliegos: resultado, descartadas, avisos, metricas: calcularMetricas(resultado, t0) };
}

export function calcularMetricas(pliegos: PliegoMaquetado[], t0: number): MetricasAlbum {
  let punt = 0;
  let recorte = 0;
  let areaTot = 0;
  let riesgo = 0;
  let rep = 0;
  let fotosN = 0;
  pliegos.forEach((p, i) => {
    punt += p.diseno.total;
    for (const h of p.diseno.huecos) {
      const a = h.rect.w * h.rect.h;
      recorte += (1 - h.encuadre.w * h.encuadre.h) * a;
      areaTot += a;
      fotosN++;
    }
    riesgo += p.diseno.avisos.filter((a) => a.tipo === 'cara-cortada' || a.tipo === 'cara-pliegue').length;
    if (i > 0 && penalizacionRitmo(pliegos[i - 1]!.diseno, p.diseno) >= 0.35) rep++;
  });
  return {
    puntuacionMedia: pliegos.length ? punt / pliegos.length : 0,
    recorteMedio: areaTot ? recorte / areaTot : 0,
    carasEnRiesgo: riesgo,
    repeticionesFamilia: rep,
    milisegundos: Math.round(performance.now() - t0),
    fotosColocadas: fotosN,
  };
}

/** Recompone un pliego tras añadir o quitar fotos, intentando mantener su familia. */
export function recomponerPliego(
  pliego: PliegoMaquetado,
  fotos: FotoMotor[],
  entrada: Pick<EntradaAlbum, 'formato' | 'estilo' | 'pesos' | 'alternativasPorPliego'>,
  indiceOrden: Map<string, number>,
): PliegoMaquetado {
  const ctx: ContextoComposicion = {
    formato: entrada.formato,
    estilo: entrada.estilo,
    pesos: pesosCompletos(entrada.pesos),
    indiceOrden,
    alternativas: entrada.alternativasPorPliego ?? 8,
    familiaPreferida: pliego.diseno?.familia,
  };
  const alts = componerPliego(fotos, ctx);
  return { ...pliego, fotos: fotos.map((f) => f.id), diseno: alts[0]!, alternativas: alts };
}
