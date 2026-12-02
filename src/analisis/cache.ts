/**
 * Caché local (IndexedDB) de análisis, miniaturas y vistas, por huella de archivo.
 * Volver a abrir una carpeta ya analizada es instantáneo.
 */
import type { ResultadoProceso } from './tipos';

const DB = 'maquetador';
const VERSION = 3;
const ANALISIS = 'analisis';
const AJUSTES = 'ajustes';
export const PROYECTOS = 'proyectos';

let db: Promise<IDBDatabase> | null = null;

function abrir(): Promise<IDBDatabase> {
  if (!db) {
    db = new Promise((ok, ko) => {
      const r = indexedDB.open(DB, VERSION);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains(ANALISIS)) d.createObjectStore(ANALISIS);
        if (!d.objectStoreNames.contains(AJUSTES)) d.createObjectStore(AJUSTES);
        if (!d.objectStoreNames.contains(PROYECTOS)) d.createObjectStore(PROYECTOS);
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ko(r.error);
    });
  }
  return db;
}

export function peticion<T>(almacen: string, modo: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return abrir().then(
    (d) =>
      new Promise<T>((ok, ko) => {
        const tx = d.transaction(almacen, modo);
        const r = fn(tx.objectStore(almacen));
        r.onsuccess = () => ok(r.result as T);
        r.onerror = () => ko(r.error);
      }),
  );
}

/** Versión del análisis: si cambia el algoritmo, se invalida la caché. */
const VERSION_ANALISIS = 3;

export function huellaArchivo(f: File, ruta: string): string {
  return `v${VERSION_ANALISIS}|${ruta}|${f.size}|${f.lastModified}`;
}

export async function leerCache(huella: string): Promise<ResultadoProceso | undefined> {
  try {
    return await peticion<ResultadoProceso | undefined>(ANALISIS, 'readonly', (s) => s.get(huella));
  } catch {
    return undefined;
  }
}

export async function guardarCache(huella: string, r: ResultadoProceso): Promise<void> {
  try {
    await peticion(ANALISIS, 'readwrite', (s) => s.put(r, huella));
  } catch {
    /* sin espacio o modo privado: se ignora */
  }
}

export async function leerAjuste<T>(clave: string): Promise<T | undefined> {
  try {
    return await peticion<T | undefined>(AJUSTES, 'readonly', (s) => s.get(clave));
  } catch {
    return undefined;
  }
}

export async function guardarAjuste(clave: string, valor: unknown): Promise<void> {
  try {
    await peticion(AJUSTES, 'readwrite', (s) => s.put(valor, clave));
  } catch {
    /* ignorado */
  }
}
