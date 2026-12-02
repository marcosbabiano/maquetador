// Utilidades compartidas por las Edge Functions del maquetador.
import postgres from 'npm:postgres@3.4.5';
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

export const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 3, idle_timeout: 20 });
export const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
export const BUCKET = 'albumes-revision';

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-albumes-clave',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function json(datos: unknown, estado = 200): Response {
  return new Response(JSON.stringify(datos), { status: estado, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

export class ErrorHttp extends Error {
  constructor(
    public estado: number,
    mensaje: string,
  ) {
    super(mensaje);
  }
}

export async function sha256(texto: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Token de 256 bits en base64url: imposible de adivinar. */
export function nuevoToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function escapar(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Registra un aviso y, si Resend está configurado, lo envía por email al estudio. */
export async function avisar(proyectoId: string, tipo: 'comentario' | 'aprobacion' | 'aprobacion-final', datos: Record<string, unknown>) {
  const [n] = await sql`insert into albumes.notificaciones (proyecto_id, tipo, datos) values (${proyectoId}, ${tipo}, ${sql.json(datos as never)}) returning id`;
  const clave = Deno.env.get('RESEND_API_KEY');
  if (!clave) {
    await sql`update albumes.notificaciones set estado = 'sin_configurar' where id = ${n!.id}`;
    return;
  }
  try {
    const [destino] = await sql`select valor from albumes.ajustes where clave = 'email_avisos'`;
    const [p] = await sql`select titulo from albumes.proyectos where id = ${proyectoId}`;
    const titulo = escapar(String(p?.titulo ?? 'Álbum'));
    const quien = escapar(String(datos.nombre ?? 'El cliente'));
    const asunto =
      tipo === 'comentario'
        ? `Nuevo comentario en «${p?.titulo}»`
        : tipo === 'aprobacion-final'
          ? `«${p?.titulo}» aprobado`
          : `Pliego aprobado en «${p?.titulo}»`;
    const cuerpo =
      tipo === 'comentario'
        ? `<p><b>${quien}</b> ha comentado el pliego ${escapar(String(datos.pliego ?? ''))} de <b>${titulo}</b>:</p><blockquote>${escapar(String(datos.texto ?? ''))}</blockquote>`
        : tipo === 'aprobacion-final'
          ? `<p><b>${quien}</b> ha dado la <b>aprobación final</b> a <b>${titulo}</b> (versión ${escapar(String(datos.version ?? ''))}).</p>`
          : `<p><b>${quien}</b> ha aprobado el pliego ${escapar(String(datos.pliego ?? ''))} de <b>${titulo}</b>.</p>`;
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: Deno.env.get('RESEND_FROM') ?? 'Álbumes <onboarding@resend.dev>',
        to: [destino?.valor ?? ''],
        subject: asunto,
        html: `<div style="font-family:Georgia,serif;font-size:16px;color:#2a241f">${cuerpo}</div>`,
      }),
    });
    if (r.ok) await sql`update albumes.notificaciones set estado = 'enviada', enviado = now() where id = ${n!.id}`;
    else await sql`update albumes.notificaciones set estado = 'error', error = ${await r.text()} where id = ${n!.id}`;
  } catch (e) {
    await sql`update albumes.notificaciones set estado = 'error', error = ${String(e)} where id = ${n!.id}`;
  }
}

export function servir(manejador: (req: Request, cuerpo: Record<string, unknown>) => Promise<unknown>) {
  Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405);
    try {
      const cuerpo = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      return json(await manejador(req, cuerpo));
    } catch (e) {
      if (e instanceof ErrorHttp) return json({ error: e.message }, e.estado);
      console.error(e);
      return json({ error: 'Error interno' }, 500);
    }
  });
}

export function texto(v: unknown, max = 4000): string {
  if (typeof v !== 'string') throw new ErrorHttp(400, 'Falta un texto');
  const t = v.trim();
  if (!t || t.length > max) throw new ErrorHttp(400, 'Texto vacío o demasiado largo');
  return t;
}

export function uuid(v: unknown): string {
  if (typeof v !== 'string' || !/^[0-9a-f-]{36}$/i.test(v)) throw new ErrorHttp(400, 'Identificador no válido');
  return v;
}
