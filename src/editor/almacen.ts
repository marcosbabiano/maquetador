/**
 * Persistencia de proyectos: local primero (IndexedDB) y sincronización con la nube.
 */
import { PROYECTOS, peticion } from '@/analisis/cache';
import { api, ErrorNube, hayClavePruebas, nubeDisponible, sesionActual } from '@/datos/nube';
import { resumen, type EstadoProyecto, type Proyecto } from './modelo';

export async function guardarLocal(p: Proyecto): Promise<void> {
  await peticion(PROYECTOS, 'readwrite', (s) => s.put(p, p.id));
}

export async function leerLocal(id: string): Promise<Proyecto | undefined> {
  return peticion<Proyecto | undefined>(PROYECTOS, 'readonly', (s) => s.get(id));
}

export async function listarLocales(): Promise<Proyecto[]> {
  const todos = await peticion<Proyecto[]>(PROYECTOS, 'readonly', (s) => s.getAll());
  return todos.sort((a, b) => b.actualizado - a.actualizado);
}

export async function borrarLocal(id: string): Promise<void> {
  await peticion(PROYECTOS, 'readwrite', (s) => s.delete(id));
}

export async function conectadoANube(): Promise<boolean> {
  if (!nubeDisponible) return false;
  if (hayClavePruebas()) return true;
  return !!(await sesionActual());
}

export interface ProyectoNube {
  id: string;
  titulo: string;
  cliente_nombre: string | null;
  estado: EstadoProyecto;
  revision: number;
  actualizado: string;
  resumen: { pliegos: number; fotos: number; usadas: number } | null;
}

export async function listarNube(): Promise<ProyectoNube[]> {
  const r = await api<{ proyectos: ProyectoNube[] }>('proyectos.listar');
  return r.proyectos;
}

export async function descargarNube(id: string): Promise<Proyecto> {
  const r = await api<{ proyecto: { documento: Proyecto; revision: number; estado: EstadoProyecto } }>('proyectos.obtener', { id });
  return { ...r.proyecto.documento, revisionServidor: r.proyecto.revision, estado: r.proyecto.estado };
}

/** Sube el proyecto; devuelve la nueva revisión del servidor. */
export async function subirNube(p: Proyecto): Promise<number> {
  const documento = { ...p, resumen: resumen(p) };
  const r = await api<{ revision: number }>('proyectos.guardar', {
    id: p.id,
    revision: p.revisionServidor,
    titulo: p.titulo || 'Sin título',
    cliente_nombre: p.cliente || null,
    cliente_email: p.clienteEmail || null,
    // El estado solo se envía al crear: después lo cambian el selector del estudio o la aprobación del cliente
    estado: p.revisionServidor ? undefined : p.estado,
    documento,
  });
  return r.revision;
}

export async function borrarNube(id: string): Promise<void> {
  try {
    await api('proyectos.borrar', { id });
  } catch (e) {
    if (!(e instanceof ErrorNube && e.estado === 404)) throw e;
  }
}

export async function cambiarEstadoNube(id: string, estado: EstadoProyecto): Promise<void> {
  if (!(await conectadoANube())) return;
  try {
    await api('proyectos.estado', { id, estado });
  } catch (e) {
    if (!(e instanceof ErrorNube && e.estado === 404)) throw e;
  }
}
