/**
 * Conexión con el puente de Supabase. El navegador solo usa la clave pública
 * (para iniciar sesión) y las Edge Functions; nunca la clave de servicio.
 */
import { createClient, type Session } from '@supabase/supabase-js';

const URL_SB = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const CLAVE_SB = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const nubeDisponible = !!(URL_SB && CLAVE_SB);

export const supabase = nubeDisponible
  ? createClient(URL_SB!, CLAVE_SB!, { auth: { persistSession: true, storageKey: 'albumes-sesion' } })
  : null;

export class ErrorNube extends Error {
  constructor(
    public estado: number,
    mensaje: string,
  ) {
    super(mensaje);
  }
}

/** Clave temporal de pruebas (solo para pruebas automáticas; se guarda en este navegador). */
function clavePruebas(): string | null {
  try {
    return localStorage.getItem('albumes.clavePruebas');
  } catch {
    return null;
  }
}

async function cabeceras(): Promise<Record<string, string>> {
  const h: Record<string, string> = { 'content-type': 'application/json', apikey: CLAVE_SB ?? '' };
  const k = clavePruebas();
  if (k) h['x-albumes-clave'] = k;
  else {
    const { data } = (await supabase?.auth.getSession()) ?? { data: { session: null } };
    if (data.session) h.authorization = `Bearer ${data.session.access_token}`;
  }
  return h;
}

async function llamar<T>(funcion: string, cuerpo: Record<string, unknown>, conSesion: boolean): Promise<T> {
  if (!nubeDisponible) throw new ErrorNube(0, 'La nube no está configurada');
  const r = await fetch(`${URL_SB}/functions/v1/${funcion}`, {
    method: 'POST',
    headers: conSesion ? await cabeceras() : { 'content-type': 'application/json', apikey: CLAVE_SB! },
    body: JSON.stringify(cuerpo),
  });
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErrorNube(r.status, (datos as { error?: string }).error ?? `Error ${r.status}`);
  return datos as T;
}

export const api = <T = Record<string, unknown>>(accion: string, datos: Record<string, unknown> = {}) =>
  llamar<T>('albumes-api', { accion, ...datos }, true);

export const revisionPublica = <T = Record<string, unknown>>(token: string, accion: string, datos: Record<string, unknown> = {}) =>
  llamar<T>('albumes-revision', { token, accion, ...datos }, false);

export async function sesionActual(): Promise<Session | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session;
}

export function hayClavePruebas(): boolean {
  return !!clavePruebas();
}
