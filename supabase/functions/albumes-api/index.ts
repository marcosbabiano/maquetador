// API del estudio: proyectos, versiones de revisión, enlaces y comentarios.
// Solo para miembros del estudio (sesión de Supabase Auth con email en albumes.miembros).
import { admin, BUCKET, ErrorHttp, nuevoToken, servir, sha256, sql, texto, uuid } from '../_compartido/comun.ts';

const ESTADOS = ['pendiente', 'en_edicion', 'en_revision', 'aprobado', 'finalizado'];

async function identificar(req: Request): Promise<{ email: string; userId: string | null }> {
  const clave = req.headers.get('x-albumes-clave');
  if (clave) {
    const [a] = await sql`select valor from albumes.ajustes where clave = 'clave_pruebas'`;
    if (a && a.valor.hash === (await sha256(clave)) && new Date(a.valor.caduca) > new Date()) return { email: 'pruebas', userId: null };
    throw new ErrorHttp(401, 'Clave no válida');
  }
  const jwt = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!jwt) throw new ErrorHttp(401, 'Inicia sesión');
  const { data, error } = await admin.auth.getUser(jwt);
  const u = data?.user;
  if (error || !u?.email) throw new ErrorHttp(401, 'Sesión no válida');
  if (!u.email_confirmed_at) throw new ErrorHttp(403, 'Confirma tu email antes de entrar');
  const email = u.email.toLowerCase();
  const [m] = await sql`select user_id from albumes.miembros where email = ${email}`;
  if (!m) throw new ErrorHttp(403, 'Esta cuenta no pertenece al estudio');
  if (!m.user_id) await sql`update albumes.miembros set user_id = ${u.id} where email = ${email} and user_id is null`;
  else if (m.user_id !== u.id) throw new ErrorHttp(403, 'Cuenta no autorizada');
  return { email, userId: u.id };
}

async function cambiarEstado(id: string, estado: string, por: string) {
  if (!ESTADOS.includes(estado)) throw new ErrorHttp(400, 'Estado no válido');
  const [p] = await sql`select estado from albumes.proyectos where id = ${id}`;
  if (!p) throw new ErrorHttp(404, 'Proyecto no encontrado');
  if (p.estado === estado) return;
  await sql`update albumes.proyectos set estado = ${estado}::albumes.estado_proyecto, actualizado = now() where id = ${id}`;
  await sql`insert into albumes.historial_estados (proyecto_id, de, a, por) values (${id}, ${p.estado}, ${estado}::albumes.estado_proyecto, ${por})`;
}

async function crearEnlace(proyectoId: string): Promise<string> {
  await sql`update albumes.enlaces_revision set revocado_en = now() where proyecto_id = ${proyectoId} and revocado_en is null`;
  const token = nuevoToken();
  await sql`insert into albumes.enlaces_revision (proyecto_id, token_hash) values (${proyectoId}, ${await sha256(token)})`;
  return token;
}

servir(async (req, c) => {
  const yo = await identificar(req);
  switch (c.accion) {
    case 'yo':
      return { email: yo.email };

    case 'proyectos.listar':
      return {
        proyectos: await sql`
          select id, titulo, cliente_nombre, cliente_email, fecha, estado, revision, creado, actualizado, documento -> 'resumen' as resumen
          from albumes.proyectos order by actualizado desc limit 500`,
      };

    case 'proyectos.obtener': {
      const [p] = await sql`select * from albumes.proyectos where id = ${uuid(c.id)}`;
      if (!p) throw new ErrorHttp(404, 'Proyecto no encontrado');
      return { proyecto: p };
    }

    case 'proyectos.guardar': {
      // Guardado con control de revisión; si el proyecto no existe se crea (local primero).
      const id = uuid(c.id);
      const rev = Number(c.revision ?? 0);
      const doc = (c.documento ?? {}) as Record<string, unknown>;
      const titulo = texto(c.titulo ?? doc.titulo ?? 'Sin título', 200);
      const cliente = typeof c.cliente_nombre === 'string' ? c.cliente_nombre.slice(0, 200) : null;
      const email = typeof c.cliente_email === 'string' ? c.cliente_email.slice(0, 200) : null;
      const estado = typeof c.estado === 'string' && ESTADOS.includes(c.estado) ? c.estado : null;
      const [act] = await sql`
        update albumes.proyectos set documento = ${sql.json(doc as never)}, titulo = ${titulo}, cliente_nombre = ${cliente},
          cliente_email = ${email}, revision = revision + 1, actualizado = now()
        where id = ${id} and revision = ${rev} returning revision`;
      if (act) {
        if (estado) await cambiarEstado(id, estado, yo.email);
        return { revision: act.revision };
      }
      const [existe] = await sql`select revision from albumes.proyectos where id = ${id}`;
      if (existe) throw new ErrorHttp(409, `Conflicto de versión (servidor ${existe.revision})`);
      const [nuevo] = await sql`
        insert into albumes.proyectos (id, titulo, cliente_nombre, cliente_email, documento, revision, creado_por, estado)
        values (${id}, ${titulo}, ${cliente}, ${email}, ${sql.json(doc as never)}, 1, ${yo.userId}, ${estado ?? 'pendiente'}::albumes.estado_proyecto)
        returning revision`;
      return { revision: nuevo!.revision };
    }

    case 'proyectos.estado':
      await cambiarEstado(uuid(c.id), String(c.estado), yo.email);
      return { ok: true };

    case 'proyectos.borrar': {
      const id = uuid(c.id);
      const { data } = await admin.storage.from(BUCKET).list(id, { limit: 1000 });
      for (const carpeta of data ?? []) {
        const { data: arch } = await admin.storage.from(BUCKET).list(`${id}/${carpeta.name}`, { limit: 1000 });
        if (arch?.length) await admin.storage.from(BUCKET).remove(arch.map((a) => `${id}/${carpeta.name}/${a.name}`));
      }
      await sql`delete from albumes.proyectos where id = ${id}`;
      return { ok: true };
    }

    case 'revision.preparar': {
      // Crea una versión (aún no publicada) y devuelve URLs firmadas de subida para cada pliego.
      const proyectoId = uuid(c.proyectoId);
      const pliegos = (c.pliegos ?? []) as { id: string; ancho: number; alto: number; etiqueta?: string }[];
      if (!Array.isArray(pliegos) || !pliegos.length || pliegos.length > 200) throw new ErrorHttp(400, 'Pliegos no válidos');
      const [p] = await sql`select id from albumes.proyectos where id = ${proyectoId}`;
      if (!p) throw new ErrorHttp(404, 'Guarda el proyecto antes de enviarlo');
      const [{ n }] = await sql`select coalesce(max(numero), 0) + 1 as n from albumes.versiones where proyecto_id = ${proyectoId}`;
      const versionId = crypto.randomUUID();
      const lista = pliegos.map((pl, i) => ({
        id: String(pl.id).slice(0, 80),
        ruta: `${proyectoId}/${versionId}/${String(i + 1).padStart(3, '0')}.jpg`,
        ancho: Number(pl.ancho) || 0,
        alto: Number(pl.alto) || 0,
        etiqueta: typeof pl.etiqueta === 'string' ? pl.etiqueta.slice(0, 40) : String(i + 1),
      }));
      await sql`
        insert into albumes.versiones (id, proyecto_id, numero, documento, pliegos, nota)
        values (${versionId}, ${proyectoId}, ${n}, ${sql.json((c.documento ?? {}) as never)}, ${sql.json(lista as never)}, ${typeof c.nota === 'string' ? c.nota.slice(0, 2000) : null})`;
      const subidas = [];
      for (const pl of lista) {
        const { data, error } = await admin.storage.from(BUCKET).createSignedUploadUrl(pl.ruta, { upsert: true });
        if (error) throw new ErrorHttp(500, 'No se pudo preparar la subida');
        subidas.push({ pliegoId: pl.id, ruta: pl.ruta, url: data.signedUrl });
      }
      return { versionId, numero: n, subidas };
    }

    case 'revision.publicar': {
      const versionId = uuid(c.versionId);
      const [v] = await sql`update albumes.versiones set publicada = true where id = ${versionId} returning proyecto_id, numero`;
      if (!v) throw new ErrorHttp(404, 'Versión no encontrada');
      await cambiarEstado(v.proyecto_id, 'en_revision', yo.email);
      const [activo] = await sql`select id from albumes.enlaces_revision where proyecto_id = ${v.proyecto_id} and revocado_en is null`;
      const token = activo && !c.nuevoEnlace ? null : await crearEnlace(v.proyecto_id);
      return { numero: v.numero, token };
    }

    case 'revision.nuevoEnlace':
      return { token: await crearEnlace(uuid(c.proyectoId)) };

    case 'revision.revocar':
      await sql`update albumes.enlaces_revision set revocado_en = now() where proyecto_id = ${uuid(c.proyectoId)} and revocado_en is null`;
      return { ok: true };

    case 'revision.estado': {
      const proyectoId = uuid(c.proyectoId);
      const versiones = await sql`select id, numero, publicada, nota, creado, pliegos from albumes.versiones where proyecto_id = ${proyectoId} order by numero desc`;
      const ids = versiones.map((v) => v.id);
      const comentarios = ids.length ? await sql`select * from albumes.comentarios where version_id = any(${ids}) order by creado` : [];
      const aprobaciones = ids.length ? await sql`select * from albumes.aprobaciones where version_id = any(${ids}) order by creado` : [];
      const enlaces = await sql`select id, creado, revocado_en, ultimo_acceso from albumes.enlaces_revision where proyecto_id = ${proyectoId} order by creado desc`;
      const historial = await sql`select de, a, por, fecha from albumes.historial_estados where proyecto_id = ${proyectoId} order by fecha desc limit 50`;
      return { versiones, comentarios, aprobaciones, enlaces, historial };
    }

    case 'comentarios.responder': {
      const [v] = await sql`select id from albumes.versiones where id = ${uuid(c.versionId)}`;
      if (!v) throw new ErrorHttp(404, 'Versión no encontrada');
      const [com] = await sql`
        insert into albumes.comentarios (version_id, pliego_id, x, y, texto, autor, nombre, padre_id)
        values (${v.id}, ${String(c.pliegoId).slice(0, 80)}, ${c.x ?? null}, ${c.y ?? null}, ${texto(c.texto)}, 'estudio', 'Estudio', ${c.padreId ? uuid(c.padreId) : null})
        returning *`;
      return { comentario: com };
    }

    case 'comentarios.estado':
      await sql`update albumes.comentarios set estado = ${c.estado === 'resuelto' ? 'resuelto' : 'abierto'} where id = ${uuid(c.id)}`;
      return { ok: true };

    default:
      throw new ErrorHttp(400, 'Acción desconocida');
  }
});
