// Revisión pública para el cliente: acceso solo con un token de enlace válido (sin registro).
import { admin, avisar, BUCKET, ErrorHttp, servir, sha256, sql, texto, uuid } from '../_compartido/comun.ts';

async function resolver(token: unknown): Promise<string> {
  if (typeof token !== 'string' || token.length < 30 || token.length > 100) throw new ErrorHttp(404, 'Enlace no válido');
  const [e] = await sql`
    update albumes.enlaces_revision set ultimo_acceso = now()
    where token_hash = ${await sha256(token)} and revocado_en is null and (caduca is null or caduca > now())
    returning proyecto_id`;
  if (!e) throw new ErrorHttp(404, 'Este enlace ya no está disponible');
  return e.proyecto_id;
}

async function versionDe(proyectoId: string, versionId: unknown) {
  const [v] = await sql`select id, numero from albumes.versiones where id = ${uuid(versionId)} and proyecto_id = ${proyectoId} and publicada`;
  if (!v) throw new ErrorHttp(404, 'Versión no encontrada');
  return v;
}

async function limite(proyectoId: string) {
  const [{ n }] = await sql`
    select count(*)::int as n from albumes.comentarios c join albumes.versiones v on v.id = c.version_id
    where v.proyecto_id = ${proyectoId} and c.creado > now() - interval '1 minute'`;
  if (n > 30) throw new ErrorHttp(429, 'Demasiados comentarios seguidos; espera un momento');
}

servir(async (_req, c) => {
  const proyectoId = await resolver(c.token);
  switch (c.accion) {
    case 'ver': {
      const [p] = await sql`select titulo, cliente_nombre, estado from albumes.proyectos where id = ${proyectoId}`;
      const versiones = await sql`
        select id, numero, nota, creado, pliegos from albumes.versiones
        where proyecto_id = ${proyectoId} and publicada order by numero desc`;
      if (!versiones.length) throw new ErrorHttp(404, 'Todavía no hay ninguna versión publicada');
      const elegida = (c.numero ? versiones.find((v) => v.numero === Number(c.numero)) : null) ?? versiones[0]!;
      const pliegos = elegida.pliegos as { id: string; ruta: string; ancho: number; alto: number; etiqueta: string }[];
      const { data: firmadas } = await admin.storage.from(BUCKET).createSignedUrls(
        pliegos.map((x) => x.ruta),
        3600,
      );
      const comentarios = await sql`
        select id, pliego_id, x, y, texto, autor, nombre, estado, padre_id, creado from albumes.comentarios
        where version_id = ${elegida.id} order by creado`;
      const aprobaciones = await sql`select pliego_id, nombre, creado from albumes.aprobaciones where version_id = ${elegida.id}`;
      return {
        proyecto: { titulo: p?.titulo, cliente: p?.cliente_nombre, estado: p?.estado },
        versiones: versiones.map((v) => ({ id: v.id, numero: v.numero, creado: v.creado, nota: v.nota })),
        version: {
          id: elegida.id,
          numero: elegida.numero,
          nota: elegida.nota,
          pliegos: pliegos.map((x, i) => ({ id: x.id, ancho: x.ancho, alto: x.alto, etiqueta: x.etiqueta, url: firmadas?.[i]?.signedUrl ?? null })),
        },
        comentarios,
        aprobaciones,
      };
    }

    case 'comentar': {
      await limite(proyectoId);
      const v = await versionDe(proyectoId, c.versionId);
      const x = typeof c.x === 'number' ? Math.min(1, Math.max(0, c.x)) : null;
      const y = typeof c.y === 'number' ? Math.min(1, Math.max(0, c.y)) : null;
      const nombre = typeof c.nombre === 'string' ? c.nombre.trim().slice(0, 120) || null : null;
      const [com] = await sql`
        insert into albumes.comentarios (version_id, pliego_id, x, y, texto, autor, nombre)
        values (${v.id}, ${String(c.pliegoId).slice(0, 80)}, ${x}, ${y}, ${texto(c.texto)}, 'cliente', ${nombre})
        returning id, pliego_id, x, y, texto, autor, nombre, estado, padre_id, creado`;
      const etiqueta = String(c.etiqueta ?? '').slice(0, 40);
      // El aviso no bloquea la respuesta
      // @ts-ignore EdgeRuntime existe en Supabase
      EdgeRuntime.waitUntil(avisar(proyectoId, 'comentario', { nombre, texto: com!.texto, pliego: etiqueta, version: v.numero }));
      return { comentario: com };
    }

    case 'aprobar': {
      const v = await versionDe(proyectoId, c.versionId);
      const nombre = texto(c.nombre, 120);
      const pliegoId = c.pliegoId == null ? null : String(c.pliegoId).slice(0, 80);
      await sql`insert into albumes.aprobaciones (version_id, pliego_id, nombre) values (${v.id}, ${pliegoId}, ${nombre}) on conflict do nothing`;
      if (pliegoId == null) {
        const [p] = await sql`select estado from albumes.proyectos where id = ${proyectoId}`;
        if (p && p.estado !== 'aprobado' && p.estado !== 'finalizado') {
          await sql`update albumes.proyectos set estado = 'aprobado', actualizado = now() where id = ${proyectoId}`;
          await sql`insert into albumes.historial_estados (proyecto_id, de, a, por) values (${proyectoId}, ${p.estado}, 'aprobado', ${'cliente: ' + nombre})`;
        }
      }
      // @ts-ignore EdgeRuntime existe en Supabase
      EdgeRuntime.waitUntil(
        avisar(proyectoId, pliegoId == null ? 'aprobacion-final' : 'aprobacion', { nombre, pliego: String(c.etiqueta ?? ''), version: v.numero }),
      );
      return { ok: true };
    }

    case 'retirar': {
      const v = await versionDe(proyectoId, c.versionId);
      const [final] = await sql`select 1 from albumes.aprobaciones where version_id = ${v.id} and pliego_id is null`;
      if (final) throw new ErrorHttp(409, 'El álbum ya tiene la aprobación final');
      await sql`delete from albumes.aprobaciones where version_id = ${v.id} and pliego_id = ${String(c.pliegoId)}`;
      return { ok: true };
    }

    default:
      throw new ErrorHttp(400, 'Acción desconocida');
  }
});
