/**
 * Revisión del cliente (enlace privado, sin registro, pensada para móvil):
 * paso de página, comentarios sobre la foto, aprobación por pliego y final.
 */
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorNube, revisionPublica } from '@/datos/nube';
import { Icono } from '@/ui/controles';

interface PliegoV {
  id: string;
  ancho: number;
  alto: number;
  etiqueta: string;
  url: string | null;
}
interface Comentario {
  id: string;
  pliego_id: string;
  x: number | null;
  y: number | null;
  texto: string;
  autor: 'cliente' | 'estudio';
  nombre: string | null;
  estado: string;
  creado: string;
}
interface Datos {
  proyecto: { titulo: string; cliente: string | null; estado: string };
  versiones: { id: string; numero: number; creado: string; nota: string | null }[];
  version: { id: string; numero: number; nota: string | null; pliegos: PliegoV[] };
  comentarios: Comentario[];
  aprobaciones: { pliego_id: string | null; nombre: string; creado: string }[];
}

const DURACION = 0.75;

function Mitad({ url, lado, sombra }: { url: string | null; lado: 'izq' | 'der'; sombra?: boolean }) {
  return (
    <div
      className={`mitad ${lado}`}
      style={{
        backgroundImage: url ? `url("${url}")` : undefined,
        backgroundPosition: lado === 'izq' ? 'left center' : 'right center',
      }}
    >
      {sombra && <div className={`sombra-hoja ${lado}`} />}
    </div>
  );
}

function Libro({
  pliegos,
  indice,
  setIndice,
  comentarios,
  marcando,
  alMarcar,
  activo,
  setActivo,
}: {
  pliegos: PliegoV[];
  indice: number;
  setIndice: (i: number) => void;
  comentarios: Comentario[];
  marcando: boolean;
  alMarcar: (x: number, y: number) => void;
  activo: string | null;
  setActivo: (id: string | null) => void;
}) {
  const [giro, setGiro] = useState<{ hacia: number; dir: 1 | -1 } | null>(null);
  const toque = useRef<{ x: number; y: number; t: number } | null>(null);
  const p = pliegos[indice]!;
  const proporcion = p.ancho && p.alto ? p.ancho / p.alto : 2;

  const pasar = useCallback(
    (dir: 1 | -1) => {
      const hacia = indice + dir;
      if (giro || hacia < 0 || hacia >= pliegos.length) return;
      setGiro({ hacia, dir });
      setTimeout(() => {
        setIndice(hacia);
        setGiro(null);
      }, DURACION * 1000);
    },
    [giro, indice, pliegos.length, setIndice],
  );

  useEffect(() => {
    const t = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'TEXTAREA' || (e.target as HTMLElement).tagName === 'INPUT') return;
      if (e.key === 'ArrowRight') pasar(1);
      if (e.key === 'ArrowLeft') pasar(-1);
    };
    window.addEventListener('keydown', t);
    return () => window.removeEventListener('keydown', t);
  }, [pasar]);

  const actual = p;
  const destino = giro ? pliegos[giro.hacia]! : null;
  const marcas = comentarios.filter((c) => c.pliego_id === p.id && c.x != null && c.y != null);

  return (
    <div
      className={`libro ${marcando ? 'marcando' : ''}`}
      style={{ aspectRatio: `${proporcion}` }}
      onPointerDown={(e) => (toque.current = { x: e.clientX, y: e.clientY, t: Date.now() })}
      onPointerUp={(e) => {
        const t0 = toque.current;
        toque.current = null;
        if (!t0) return;
        const dx = e.clientX - t0.x;
        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(e.clientY - t0.y) && !marcando) {
          pasar(dx < 0 ? 1 : -1);
          return;
        }
        if (marcando && Math.abs(dx) < 8) {
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          alMarcar((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
        }
      }}
      data-prueba="libro"
    >
      {/* Capa base: lo que queda debajo de la hoja que gira */}
      {giro && destino ? (
        giro.dir === 1 ? (
          <>
            <Mitad url={actual.url} lado="izq" />
            <Mitad url={destino.url} lado="der" />
          </>
        ) : (
          <>
            <Mitad url={destino.url} lado="izq" />
            <Mitad url={actual.url} lado="der" />
          </>
        )
      ) : (
        <>
          <Mitad url={actual.url} lado="izq" />
          <Mitad url={actual.url} lado="der" />
        </>
      )}
      {/* Hoja que gira */}
      {giro && destino && (
        <motion.div
          className={`hoja ${giro.dir === 1 ? 'adelante' : 'atras'}`}
          initial={{ rotateY: 0 }}
          animate={{ rotateY: giro.dir === 1 ? -180 : 180 }}
          transition={{ duration: DURACION, ease: [0.45, 0.05, 0.25, 1] }}
        >
          <div className="cara frente">
            <Mitad url={actual.url} lado={giro.dir === 1 ? 'der' : 'izq'} sombra />
          </div>
          <div className="cara dorso">
            <Mitad url={destino.url} lado={giro.dir === 1 ? 'izq' : 'der'} sombra />
          </div>
        </motion.div>
      )}
      <div className="lomo-libro" />
      {!giro &&
        marcas.map((c, k) => (
          <button
            key={c.id}
            className={`chincheta ${activo === c.id ? 'activa' : ''} ${c.estado === 'resuelto' ? 'resuelta' : ''}`}
            style={{ left: `${c.x! * 100}%`, top: `${c.y! * 100}%` }}
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            onClick={() => setActivo(activo === c.id ? null : c.id)}
          >
            <span>{k + 1}</span>
          </button>
        ))}
    </div>
  );
}

export function RevisionCliente({ token }: { token: string }) {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [indice, setIndice] = useState(0);
  const [marcando, setMarcando] = useState(false);
  const [borrador, setBorrador] = useState<{ x: number | null; y: number | null } | null>(null);
  const [texto, setTexto] = useState('');
  const [nombre, setNombre] = useState(() => {
    try {
      return localStorage.getItem('revision.nombre') ?? '';
    } catch {
      return '';
    }
  });
  const [activo, setActivo] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [confirmarFinal, setConfirmarFinal] = useState(false);
  const [vistaPrevia, setVistaPrevia] = useState(false);

  const cargar = useCallback(
    async (numero?: number) => {
      try {
        const d = await revisionPublica<Datos>(token, 'ver', numero ? { numero } : {});
        setDatos(d);
        setError(null);
      } catch (e) {
        setError(e instanceof ErrorNube ? e.message : 'No se pudo cargar el álbum');
      }
    },
    [token],
  );
  useEffect(() => {
    void cargar();
  }, [cargar]);
  useEffect(() => {
    try {
      localStorage.setItem('revision.nombre', nombre);
    } catch {
      /* sin almacenamiento */
    }
  }, [nombre]);

  if (error)
    return (
      <div className="rc-error">
        <h1>Álbum no disponible</h1>
        <p>{error}</p>
        <p className="ayuda">Si crees que es un error, pide un enlace nuevo al estudio.</p>
      </div>
    );
  if (!datos)
    return (
      <div className="rc-error">
        <div className="girando" />
      </div>
    );

  const v = datos.version;
  const p = v.pliegos[indice]!;
  const aprobados = new Set(datos.aprobaciones.filter((a) => a.pliego_id).map((a) => a.pliego_id));
  const final = datos.aprobaciones.find((a) => a.pliego_id == null);
  const comentariosPliego = datos.comentarios.filter((c) => c.pliego_id === p.id);
  const esUltima = datos.versiones[0]?.id === v.id;
  const bloqueado = !!final || !esUltima;

  const comentar = async () => {
    if (!texto.trim()) return;
    setEnviando(true);
    try {
      await revisionPublica(token, 'comentar', { versionId: v.id, pliegoId: p.id, etiqueta: p.etiqueta, x: borrador?.x ?? null, y: borrador?.y ?? null, texto, nombre: nombre || null });
      setTexto('');
      setBorrador(null);
      setMarcando(false);
      await cargar(v.numero);
    } catch (e) {
      alert(e instanceof Error ? e.message : 'No se pudo enviar');
    } finally {
      setEnviando(false);
    }
  };

  const aprobar = async (pliegoId: string | null) => {
    if (!nombre.trim()) {
      const n = prompt('Escribe tu nombre para registrar la aprobación');
      if (!n?.trim()) return;
      setNombre(n.trim());
      await revisionPublica(token, 'aprobar', { versionId: v.id, pliegoId, etiqueta: p.etiqueta, nombre: n.trim() });
    } else await revisionPublica(token, 'aprobar', { versionId: v.id, pliegoId, etiqueta: p.etiqueta, nombre: nombre.trim() });
    await cargar(v.numero);
  };

  const retirar = async () => {
    await revisionPublica(token, 'retirar', { versionId: v.id, pliegoId: p.id });
    await cargar(v.numero);
  };

  return (
    <div className="rc">
      <header className="rc-cabecera">
        <div>
          <span className="etiqueta">Marcos Babiano · álbum para revisar</span>
          <h1>{datos.proyecto.titulo}</h1>
        </div>
        {datos.versiones.length > 1 && (
          <select className="selector" value={v.numero} onChange={(e) => void cargar(Number(e.target.value)).then(() => setIndice(0))} aria-label="Versión">
            {datos.versiones.map((x) => (
              <option key={x.id} value={x.numero}>
                Versión {x.numero}
                {x.id === datos.versiones[0]?.id ? ' (actual)' : ''}
              </option>
            ))}
          </select>
        )}
      </header>
      {v.nota && <div className="rc-nota">«{v.nota}»</div>}
      {final && (
        <div className="aprobado-final" style={{ margin: '0 16px 12px' }}>
          ✓ Álbum aprobado por {final.nombre} el {new Date(final.creado).toLocaleDateString('es-ES')}
        </div>
      )}
      {!esUltima && <div className="aviso-suave" style={{ margin: '0 16px 12px' }}>Estás viendo una versión anterior.</div>}

      <div className="rc-escenario">
        <Libro
          pliegos={v.pliegos}
          indice={indice}
          setIndice={(i) => {
            setIndice(i);
            setActivo(null);
            setBorrador(null);
          }}
          comentarios={datos.comentarios}
          marcando={marcando}
          alMarcar={(x, y) => setBorrador({ x, y })}
          activo={activo}
          setActivo={setActivo}
        />
        {borrador?.x != null && (
          <div className="rc-borrador-info">
            Punto marcado · escribe tu comentario abajo
          </div>
        )}
      </div>

      <div className="rc-navegacion">
        <button className="boton icono" disabled={indice === 0} onClick={() => setIndice(indice - 1)} aria-label="Anterior">
          <Icono nombre="izq" />
        </button>
        <span className="num">
          {indice + 1} <span style={{ color: 'var(--tinta-3)' }}>/ {v.pliegos.length}</span>
        </span>
        <button className="boton icono" disabled={indice >= v.pliegos.length - 1} onClick={() => setIndice(indice + 1)} aria-label="Siguiente">
          <Icono nombre="der" />
        </button>
        <button className="boton fantasma" onClick={() => setVistaPrevia(true)}>
          <Icono nombre="rejilla" /> Todos
        </button>
      </div>

      <section className="rc-panel">
        <div className="fila" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <span className="etiqueta" style={{ margin: 0 }}>
            Pliego {p.etiqueta} · {aprobados.size} de {v.pliegos.length} aprobados
          </span>
          {!bloqueado &&
            (aprobados.has(p.id) ? (
              <button className="boton arcilla" onClick={() => void retirar()}>
                ✓ Aprobado
              </button>
            ) : (
              <button className="boton" onClick={() => void aprobar(p.id)} data-prueba="aprobar-pliego">
                Aprobar este pliego
              </button>
            ))}
        </div>

        {comentariosPliego.length > 0 && (
          <div className="lista-comentarios" style={{ marginTop: 12 }}>
            {comentariosPliego.map((c) => {
              const n = datos.comentarios.filter((x) => x.pliego_id === p.id && x.x != null).indexOf(c);
              return (
                <div key={c.id} className={`comentario ${c.autor} ${activo === c.id ? 'activo' : ''}`} onClick={() => setActivo(c.id)}>
                  <b>
                    {n >= 0 ? `${n + 1} · ` : ''}
                    {c.autor === 'estudio' ? 'Estudio' : c.nombre || 'Tú'}
                  </b>
                  <p>{c.texto}</p>
                </div>
              );
            })}
          </div>
        )}

        {!bloqueado && (
          <div className="rc-comentar">
            <div className="fila" style={{ justifyContent: 'space-between' }}>
              <span className="etiqueta" style={{ margin: 0 }}>
                Comentar
              </span>
              <button className={`boton ${marcando ? 'arcilla' : ''}`} onClick={() => (setMarcando(!marcando), setBorrador(marcando ? null : borrador))} data-prueba="marcar">
                {marcando ? 'Toca la foto…' : '📍 Marcar en la foto'}
              </button>
            </div>
            <textarea placeholder="Escribe aquí lo que quieras cambiar de este pliego" value={texto} onChange={(e) => setTexto(e.target.value)} data-prueba="texto-comentario" />
            <div className="fila">
              <input className="campo-nombre" placeholder="Tu nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} />
              <button className="boton primario" disabled={!texto.trim() || enviando} onClick={() => void comentar()} data-prueba="enviar-comentario">
                Enviar
              </button>
            </div>
          </div>
        )}

        {!bloqueado && (
          <div className="rc-final">
            <button className="boton primario" style={{ width: '100%', justifyContent: 'center', height: 46 }} onClick={() => setConfirmarFinal(true)} data-prueba="aprobar-final">
              Aprobar el álbum completo
            </button>
            <p className="ayuda">Cuando todo esté a tu gusto. Después ya no se podrán hacer cambios en esta versión.</p>
          </div>
        )}
      </section>

      <AnimatePresence>
        {confirmarFinal && (
          <>
            <motion.div className="velo" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setConfirmarFinal(false)} />
            <motion.form
              className="dialogo"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              onSubmit={async (e) => {
                e.preventDefault();
                if (!nombre.trim()) return;
                await aprobar(null);
                setConfirmarFinal(false);
              }}
            >
              <h2>Aprobar el álbum</h2>
              <p className="ayuda" style={{ marginBottom: 12 }}>
                Confirmas que la versión {v.numero} está lista para imprimir. {v.pliegos.length - aprobados.size > 0 ? `Quedan ${v.pliegos.length - aprobados.size} pliegos sin aprobar uno a uno; se aprobarán todos.` : ''}
              </p>
              <label className="campo">
                Tu nombre
                <input value={nombre} onChange={(e) => setNombre(e.target.value)} required data-prueba="nombre-final" />
              </label>
              <button className="boton primario" type="submit" style={{ marginTop: 16, width: '100%', justifyContent: 'center', height: 44 }} data-prueba="confirmar-final">
                Aprobar definitivamente
              </button>
            </motion.form>
          </>
        )}
        {vistaPrevia && (
          <>
            <motion.div className="velo" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setVistaPrevia(false)} />
            <motion.div className="rc-todos" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 30 }}>
              {v.pliegos.map((x, i) => (
                <button
                  key={x.id}
                  className="rc-todos-item"
                  onClick={() => {
                    setIndice(i);
                    setVistaPrevia(false);
                  }}
                >
                  {x.url && <img src={x.url} alt={`Pliego ${x.etiqueta}`} loading="lazy" />}
                  <span>
                    {x.etiqueta}
                    {aprobados.has(x.id) ? ' ✓' : ''}
                    {datos.comentarios.some((c) => c.pliego_id === x.id) ? ' · 💬' : ''}
                  </span>
                </button>
              ))}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
