/**
 * Lectura de la carpeta de originales: File System Access API (Chrome) con
 * alternativa de <input webkitdirectory>. Las subcarpetas se proponen como capítulos.
 */
import { guardarAjuste, leerAjuste } from './cache';

export interface ArchivoFoto {
  file: File;
  /** Ruta relativa dentro de la carpeta elegida. */
  ruta: string;
  /** Subcarpeta de primer nivel (propuesta de capítulo) o null. */
  carpeta: string | null;
}

const EXT = /\.(jpe?g|png|webp|avif)$/i;

export const soportaCarpetas = typeof window !== 'undefined' && 'showDirectoryPicker' in window;

async function recorrer(dir: FileSystemDirectoryHandle, prefijo: string, out: ArchivoFoto[]) {
  // @ts-expect-error: entries() existe en Chrome
  for await (const [nombre, h] of dir.entries() as AsyncIterable<[string, FileSystemHandle]>) {
    if (nombre.startsWith('.')) continue;
    const ruta = prefijo ? `${prefijo}/${nombre}` : nombre;
    if (h.kind === 'directory') await recorrer(h as FileSystemDirectoryHandle, ruta, out);
    else if (EXT.test(nombre)) {
      const file = await (h as FileSystemFileHandle).getFile();
      const partes = ruta.split('/');
      out.push({ file, ruta, carpeta: partes.length > 1 ? partes[0]! : null });
    }
  }
}

export async function leerCarpeta(dir: FileSystemDirectoryHandle): Promise<ArchivoFoto[]> {
  const out: ArchivoFoto[] = [];
  await recorrer(dir, '', out);
  return out;
}

export async function elegirCarpeta(): Promise<{ nombre: string; archivos: ArchivoFoto[] } | null> {
  try {
    // @ts-expect-error: API de Chrome
    const dir: FileSystemDirectoryHandle = await window.showDirectoryPicker({ id: 'originales', mode: 'read' });
    await guardarAjuste('ultimaCarpeta', dir);
    return { nombre: dir.name, archivos: await leerCarpeta(dir) };
  } catch (e) {
    if ((e as DOMException)?.name === 'AbortError') return null;
    throw e;
  }
}

/** Reabre la última carpeta (pide permiso de nuevo si hace falta). */
export async function reabrirUltima(): Promise<{ nombre: string; archivos: ArchivoFoto[] } | null> {
  const dir = await leerAjuste<FileSystemDirectoryHandle>('ultimaCarpeta');
  if (!dir) return null;
  // @ts-expect-error: API de Chrome
  let permiso = await dir.queryPermission({ mode: 'read' });
  // @ts-expect-error: API de Chrome
  if (permiso !== 'granted') permiso = await dir.requestPermission({ mode: 'read' });
  if (permiso !== 'granted') return null;
  return { nombre: dir.name, archivos: await leerCarpeta(dir) };
}

export async function nombreUltimaCarpeta(): Promise<string | null> {
  const dir = await leerAjuste<FileSystemDirectoryHandle>('ultimaCarpeta');
  return dir?.name ?? null;
}

export function desdeInput(lista: FileList): ArchivoFoto[] {
  const out: ArchivoFoto[] = [];
  for (const file of Array.from(lista)) {
    if (!EXT.test(file.name)) continue;
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    // Quita la carpeta raíz elegida
    const partes = rel.split('/');
    const ruta = partes.length > 1 ? partes.slice(1).join('/') : rel;
    const sub = ruta.split('/');
    out.push({ file, ruta, carpeta: sub.length > 1 ? sub[0]! : null });
  }
  return out;
}
