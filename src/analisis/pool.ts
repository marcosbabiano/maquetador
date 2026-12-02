/**
 * Pool de workers de importación: reparte las fotos entre varios núcleos sin
 * bloquear la interfaz, con caché y avisos de progreso.
 */
import * as Comlink from 'comlink';
import { guardarCache, huellaArchivo, leerCache } from './cache';
import type { ArchivoFoto } from './fuente';
import type { ApiProcesar } from './procesar.worker';
import type { ResultadoProceso } from './tipos';

interface Trabajador {
  worker: Worker;
  api: Comlink.Remote<ApiProcesar>;
}

let trabajadores: Trabajador[] = [];

function numeroTrabajadores(): number {
  const n = (navigator.hardwareConcurrency || 4) - 1;
  return Math.max(1, Math.min(6, n));
}

function asegurarPool(): Trabajador[] {
  if (!trabajadores.length) {
    trabajadores = Array.from({ length: numeroTrabajadores() }, () => {
      const worker = new Worker(new URL('./procesar.worker.ts', import.meta.url), { type: 'module' });
      return { worker, api: Comlink.wrap<ApiProcesar>(worker) };
    });
  }
  return trabajadores;
}

export interface Progreso {
  hechas: number;
  total: number;
  desdeCache: number;
}

export interface Tarea {
  cancelar: () => void;
  fin: Promise<void>;
}

export function procesarArchivos(
  archivos: ArchivoFoto[],
  alTerminarUna: (i: number, r: ResultadoProceso | null, error?: unknown) => void,
  alProgresar: (p: Progreso) => void,
): Tarea {
  const pool = asegurarPool();
  const base = import.meta.env.BASE_URL;
  let siguiente = 0;
  let hechas = 0;
  let desdeCache = 0;
  let cancelado = false;
  const total = archivos.length;

  const bucle = async (t: Trabajador) => {
    while (!cancelado) {
      const i = siguiente++;
      if (i >= total) return;
      const a = archivos[i]!;
      const huella = huellaArchivo(a.file, a.ruta);
      try {
        let r = await leerCache(huella);
        if (r) desdeCache++;
        else {
          r = await t.api.procesar(a.file, base);
          void guardarCache(huella, r);
        }
        if (!cancelado) alTerminarUna(i, r);
      } catch (e) {
        if (!cancelado) alTerminarUna(i, null, e);
      }
      hechas++;
      if (!cancelado) alProgresar({ hechas, total, desdeCache });
    }
  };
  const fin = Promise.all(pool.map(bucle)).then(() => undefined);
  return {
    cancelar: () => {
      cancelado = true;
    },
    fin,
  };
}
