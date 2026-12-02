/**
 * Panel de revisión del estudio: enviar una versión al cliente, gestionar el
 * enlace privado y ver comentarios y aprobaciones por pliego.
 */
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useState } from 'react';
import { api, ErrorNube } from '@/datos/nube';
import { Icono } from '@/ui/controles';
import { conectadoANube } from './almacen';
import { useEditor } from './estado';
import { renderizarPliego } from './render';

interface Comentario {
  id: string;
  version_id: string;
  pliego_id: string;
  x: number | null;
  y: number | null;
  texto: string;
  autor: 'cliente' | 'estudio';
  nombre: string | null;
  estado: 'abierto' | 'resuelto';
  creado: string;
}
interface Aprobacion {
  version_id: string;
  pliego_id: string | null;
  nombre: string;
  creado: string;
}
interface Version {
  id: string;
  numero: number;
  publicada: boolean;
  creado: string;
  nota: string | null;
}
interface EstadoRevision {
  versiones: Version[];
  comentarios: Comentario[];
  aprobaciones: Aprobacion[];
  enlaces: { id: string; creado: string; revocado_en: string | null; ultimo_acceso: string | null }[];
}

export function enlaceDe(token: string): string {
  return `${location.origin}/r/${token}`;
}

export function PanelRevision({ abierto, cerrar }: { abierto: boolean; cerrar: () => void }) {
  const proyecto = useEditor((s) => s.proyecto)!;
  const medios = useEditor((s) => s.medios);
  const irA = useEditor((s) => s.irA);
  const [datos, setDatos] = useState<EstadoRevision | null>(null);
  const [conectado, setConectado] = useState<boolean | null>(null);
  const [progreso, setProgreso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nota, setNota] = useState('');
  const [copiado, setCopiado] = useState(false);
  const token = proyecto.revision?.token;

  const cargar = useCallback(async () => {
    try {
      const d = await api<EstadoRevision>('revision.estado', { proyectoId: proyecto.id });
      setDatos(d);
      const ultima = d.versiones.find((v) => v.publicada);
      const final = d.aprobaciones.some((a) => a.version_id === ultima?.id && a.pliego_id == null);
      const est = useEditor.getState().proyecto?.estado;
      if (final && est !== 'aprobado' && est !== 'finalizado') useEditor.getState().cambiar((b) => void (b.estado = 'aprobado'));
    } catch (e) {
      if (!(e instanceof ErrorNube && e.estado === 404)) setError(e instanceof Error ? e.message : 'Error');
    }
  }, [proyecto.id]);

  useEffect(() => {
    if (!abierto) return;
    void conectadoANube().then((ok) => {
      setConectado(ok);
      if (ok) void cargar();
    });
  }, [abierto, cargar]);

  const enviar = async () => {
    setError(null);
    try {
      setProgreso('Guardando el proyecto…');
      await useEditor.getState().sincronizarAhora();
      const p = useEditor.getState().proyecto!;
      const pliegos = p.pliegos.map((pl, i) => ({ id: pl.id, ancho: p.formato.anchoPagina * 2, alto: p.formato.alto, etiqueta: String(i + 1) }));
      const prep = await api<{ versionId: string; numero: number; subidas: { pliegoId: string; url: string }[] }>('revision.preparar', {
        proyectoId: p.id,
        pliegos,
        nota: nota || null,
        documento: { titulo: p.titulo, formato: p.formato, pliegos: p.pliegos.map((pl) => ({ id: pl.id })) },
      });
      for (let i = 0; i < prep.subidas.length; i++) {
        setProgreso(`Preparando pliego ${i + 1} de ${prep.subidas.length}…`);
        const blob = await renderizarPliego(p.pliegos[i]!, p.formato, medios);
        const r = await fetch(prep.subidas[i]!.url, { method: 'PUT', headers: { 'content-type': 'image/jpeg', 'x-upsert': 'true' }, body: blob });
        if (!r.ok) throw new Error(`No se pudo subir el pliego ${i + 1}`);
      }
      setProgreso('Publicando…');
      const pub = await api<{ numero: number; token: string | null }>('revision.publicar', { versionId: prep.versionId, nuevoEnlace: !p.revision?.token });
      useEditor.getState().cambiar((b) => {
        b.estado = 'en_revision';
        b.revision = { token: pub.token ?? b.revision?.token, ultimaVersion: pub.numero };
      });
      setNota('');
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo enviar');
    } finally {
      setProgreso(null);
    }
  };

  const nuevoEnlace = async () => {
    const r = await api<{ token: string }>('revision.nuevoEnlace', { proyectoId: proyecto.id });
    useEditor.getState().cambiar((b) => {
      b.revision = { ...b.revision, token: r.token };
    });
    await cargar();
  };

  const revocar = async () => {
    await api('revision.revocar', { proyectoId: proyecto.id });
    useEditor.getState().cambiar((b) => {
      b.revision = { ...b.revision, token: undefined };
    });
    await cargar();
  };

  const resolver = async (c: Comentario) => {
    await api('comentarios.estado', { id: c.id, estado: c.estado === 'resuelto' ? 'abierto' : 'resuelto' });
    await cargar();
  };

  const ultima = datos?.versiones.find((v) => v.publicada);
  const comentariosUltima = datos?.comentarios.filter((c) => c.version_id === ultima?.id) ?? [];
  const aprobUltima = datos?.aprobaciones.filter((a) => a.version_id === ultima?.id) ?? [];
  const final = aprobUltima.find((a) => a.pliego_id == null);
  const indicePliego = new Map(proyecto.pliegos.map((p, i) => [p.id, i]));
  const enlaceActivo = datos?.enlaces.find((e) => !e.revocado_en);

  return (
    <AnimatePresence>
      {abierto && (
        <>
          <motion.div className="velo" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={cerrar} />
          <motion.aside
            className="cajon"
            initial={{ x: 40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 40, opacity: 0 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            data-prueba="panel-revision"
          >
            <div className="fila" style={{ justifyContent: 'space-between' }}>
              <h2>Revisión del cliente</h2>
              <button className="boton icono fantasma" onClick={cerrar}>
                <Icono nombre="cerrar" />
              </button>
            </div>
            {conectado === false && (
              <div className="aviso-suave">
                Para enviar a revisión hay que conectar con el estudio (inicio de sesión) desde la pantalla de proyectos. El trabajo local se conserva.
              </div>
            )}
            {conectado && (
              <>
                <section className="bloque">
                  <span className="etiqueta">Nueva versión</span>
                  <textarea placeholder="Nota para el cliente (opcional)" value={nota} onChange={(e) => setNota(e.target.value)} />
                  <button className="boton primario" style={{ marginTop: 10, width: '100%', justifyContent: 'center', height: 42 }} disabled={!!progreso || !proyecto.pliegos.length} onClick={enviar} data-prueba="enviar-revision">
                    {progreso ?? `Enviar versión ${(ultima?.numero ?? 0) + 1} al cliente`}
                  </button>
                  <p className="ayuda">Se suben vistas comprimidas de cada pliego (2400 px). Los originales no salen de tu ordenador.</p>
                </section>
                {(token || enlaceActivo) && (
                  <section className="bloque">
                    <span className="etiqueta">Enlace privado</span>
                    {token ? (
                      <div className="enlace">
                        <input readOnly value={enlaceDe(token)} data-prueba="enlace-revision" onFocus={(e) => e.currentTarget.select()} />
                        <button
                          className="boton"
                          onClick={() => {
                            void navigator.clipboard?.writeText(enlaceDe(token));
                            setCopiado(true);
                            setTimeout(() => setCopiado(false), 1500);
                          }}
                        >
                          {copiado ? 'Copiado' : 'Copiar'}
                        </button>
                      </div>
                    ) : (
                      <p className="ayuda">Hay un enlace activo creado en otro equipo. Genera uno nuevo para verlo aquí (el anterior dejará de funcionar).</p>
                    )}
                    <div className="fila" style={{ marginTop: 8 }}>
                      <button className="boton" onClick={nuevoEnlace}>
                        Nuevo enlace
                      </button>
                      <button className="boton" onClick={revocar}>
                        Revocar
                      </button>
                      {token && (
                        <a className="boton fantasma" href={enlaceDe(token)} target="_blank" rel="noreferrer">
                          Abrir
                        </a>
                      )}
                    </div>
                    {enlaceActivo?.ultimo_acceso && <p className="ayuda">Último acceso del cliente: {new Date(enlaceActivo.ultimo_acceso).toLocaleString('es-ES')}</p>}
                  </section>
                )}
                {ultima && (
                  <section className="bloque">
                    <span className="etiqueta">
                      Versión {ultima.numero} · {aprobUltima.filter((a) => a.pliego_id).length} de {proyecto.pliegos.length} pliegos aprobados
                    </span>
                    {final && (
                      <div className="aprobado-final">
                        ✓ Aprobación final de {final.nombre} · {new Date(final.creado).toLocaleString('es-ES')}
                      </div>
                    )}
                    {comentariosUltima.length === 0 && <p className="ayuda">Sin comentarios todavía.</p>}
                    <div className="lista-comentarios">
                      {comentariosUltima.map((c) => {
                        const i = indicePliego.get(c.pliego_id);
                        return (
                          <div key={c.id} className={`comentario ${c.estado}`}>
                            <div className="fila" style={{ justifyContent: 'space-between' }}>
                              <b>
                                {c.nombre ?? (c.autor === 'cliente' ? 'Cliente' : 'Estudio')} · pliego {i != null ? i + 1 : '?'}
                              </b>
                              <button className="mini" title={c.estado === 'resuelto' ? 'Reabrir' : 'Marcar resuelto'} onClick={() => void resolver(c)}>
                                {c.estado === 'resuelto' ? '↺' : '✓'}
                              </button>
                            </div>
                            <p>{c.texto}</p>
                            {i != null && (
                              <button
                                className="enlace-texto"
                                onClick={() => {
                                  irA(i);
                                  cerrar();
                                }}
                              >
                                Ir al pliego
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}
                {datos && datos.versiones.length > 1 && (
                  <section className="bloque">
                    <span className="etiqueta">Historial de versiones</span>
                    {datos.versiones.map((v) => (
                      <div key={v.id} className="ayuda" style={{ marginTop: 4 }}>
                        v{v.numero} · {new Date(v.creado).toLocaleString('es-ES')} · {datos.comentarios.filter((c) => c.version_id === v.id).length} comentarios
                        {v.nota ? ` · «${v.nota}»` : ''}
                      </div>
                    ))}
                  </section>
                )}
              </>
            )}
            {error && <div className="aviso">{error}</div>}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
