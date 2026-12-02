/** Inicio: proyectos (locales y en la nube), estados, nuevo proyecto y acceso del estudio. */
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Formato, NombreEstilo } from '@/motor';
import { api, hayClavePruebas, nubeDisponible, supabase } from '@/datos/nube';
import { Icono, Segmentado } from '@/ui/controles';
import { navegar } from '@/ruta';
import { borrarLocal, borrarNube, conectadoANube, descargarNube, guardarLocal, listarLocales, listarNube, type ProyectoNube } from '@/editor/almacen';
import { ESTADOS, proyectoVacio, resumen, type EstadoProyecto, type Proyecto } from '@/editor/modelo';

const FORMATOS: { id: string; texto: string; f: Formato }[] = [
  { id: '30x30', texto: '30 × 30', f: { anchoPagina: 300, alto: 300, sangrado: 3, zonaSegura: 8, zonaPliegue: 12 } },
  { id: '25x25', texto: '25 × 25', f: { anchoPagina: 250, alto: 250, sangrado: 3, zonaSegura: 8, zonaPliegue: 10 } },
  { id: '30x20', texto: '30 × 20', f: { anchoPagina: 300, alto: 200, sangrado: 3, zonaSegura: 8, zonaPliegue: 10 } },
  { id: '20x30', texto: '20 × 30', f: { anchoPagina: 200, alto: 300, sangrado: 3, zonaSegura: 8, zonaPliegue: 10 } },
  { id: '40x30', texto: '40 × 30', f: { anchoPagina: 400, alto: 300, sangrado: 3, zonaSegura: 8, zonaPliegue: 12 } },
];

interface Fila {
  id: string;
  titulo: string;
  cliente: string;
  estado: EstadoProyecto;
  actualizado: number;
  pliegos: number;
  fotos: number;
  local: boolean;
  nube: boolean;
}

function Acceso({ alCambiar }: { alCambiar: () => void }) {
  const [abierto, setAbierto] = useState(false);
  const [email, setEmail] = useState('');
  const [clave, setClave] = useState('');
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [yo, setYo] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const comprobar = useCallback(async () => {
    if (!(await conectadoANube())) return setYo(null);
    try {
      const r = await api<{ email: string }>('yo');
      setYo(r.email);
    } catch (e) {
      setYo(null);
      setMensaje(e instanceof Error ? e.message : null);
    }
  }, []);
  useEffect(() => {
    void comprobar();
  }, [comprobar]);

  if (!nubeDisponible) return null;
  const entrar = async (crear: boolean) => {
    if (!supabase) return;
    setOcupado(true);
    setMensaje(null);
    const r = crear ? await supabase.auth.signUp({ email, password: clave }) : await supabase.auth.signInWithPassword({ email, password: clave });
    setOcupado(false);
    if (r.error) return setMensaje(r.error.message === 'Invalid login credentials' ? 'Email o contraseña incorrectos.' : r.error.message);
    if (crear && !r.data.session) return setMensaje('Te hemos enviado un email para confirmar la cuenta. Confírmala y vuelve a entrar.');
    await comprobar();
    setAbierto(false);
    alCambiar();
  };
  return (
    <>
      {yo ? (
        <span className="cuenta">
          <span className="punto" style={{ background: 'var(--oliva)' }} /> {yo === 'pruebas' ? 'Modo pruebas' : yo}
          {!hayClavePruebas() && (
            <button
              className="enlace-texto"
              onClick={async () => {
                await supabase?.auth.signOut();
                setYo(null);
                alCambiar();
              }}
            >
              Salir
            </button>
          )}
        </span>
      ) : (
        <button className="boton" onClick={() => setAbierto(true)} data-prueba="conectar">
          <Icono nombre="candado" /> Conectar estudio
        </button>
      )}
      <AnimatePresence>
        {abierto && (
          <>
            <motion.div className="velo" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setAbierto(false)} />
            <motion.form
              className="dialogo"
              style={{ width: 'min(400px, calc(100vw - 32px))' }}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              onSubmit={(e) => {
                e.preventDefault();
                void entrar(false);
              }}
            >
              <h2>Acceso del estudio</h2>
              <p className="ayuda" style={{ marginBottom: 14 }}>
                Necesario para guardar en la nube y enviar álbumes a revisión. Solo pueden entrar las cuentas autorizadas del estudio.
              </p>
              <label className="campo">
                Email
                <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </label>
              <label className="campo" style={{ marginTop: 10 }}>
                Contraseña
                <input type="password" autoComplete="current-password" value={clave} onChange={(e) => setClave(e.target.value)} required minLength={8} />
              </label>
              {mensaje && <div className="aviso-suave" style={{ marginTop: 12 }}>{mensaje}</div>}
              <div className="fila" style={{ marginTop: 16 }}>
                <button className="boton primario" type="submit" disabled={ocupado} style={{ flex: 1, justifyContent: 'center' }}>
                  Entrar
                </button>
                <button className="boton" type="button" disabled={ocupado} onClick={() => void entrar(true)}>
                  Crear acceso
                </button>
              </div>
            </motion.form>
          </>
        )}
      </AnimatePresence>
    </>
  );
}

function NuevoProyecto({ abierto, cerrar }: { abierto: boolean; cerrar: () => void }) {
  const [titulo, setTitulo] = useState('');
  const [cliente, setCliente] = useState('');
  const [formato, setFormato] = useState('30x30');
  const [estilo, setEstilo] = useState<NombreEstilo>('clasico');
  const crear = async () => {
    const p = proyectoVacio(titulo.trim() || 'Nuevo álbum', FORMATOS.find((f) => f.id === formato)!.f);
    p.cliente = cliente.trim();
    p.estilo = estilo;
    await guardarLocal(p);
    navegar(`/p/${p.id}`);
  };
  return (
    <AnimatePresence>
      {abierto && (
        <>
          <motion.div className="velo" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={cerrar} />
          <motion.form
            className="dialogo"
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            onSubmit={(e) => {
              e.preventDefault();
              void crear();
            }}
          >
            <h2>Nuevo proyecto</h2>
            <label className="campo" style={{ marginTop: 14 }}>
              Título del álbum
              <input autoFocus value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="p. ej. Laura y Daniel · Comunión de Martina · Familia Ruiz" data-prueba="titulo-nuevo" />
            </label>
            <label className="campo" style={{ marginTop: 10 }}>
              Cliente
              <input value={cliente} onChange={(e) => setCliente(e.target.value)} placeholder="Nombre del cliente" />
            </label>
            <div style={{ marginTop: 14 }}>
              <span className="etiqueta">Formato (cm)</span>
              <Segmentado opciones={FORMATOS.map((f) => ({ valor: f.id, texto: f.texto }))} valor={formato} onChange={setFormato} />
              <p className="ayuda">Medidas provisionales hasta cargar los perfiles de laboratorio.</p>
            </div>
            <div style={{ marginTop: 14 }}>
              <span className="etiqueta">Estilo</span>
              <Segmentado<NombreEstilo>
                opciones={[
                  { valor: 'clasico', texto: 'Margen fino' },
                  { valor: 'sangre', texto: 'A sangre' },
                  { valor: 'aire', texto: 'Con aire' },
                ]}
                valor={estilo}
                onChange={setEstilo}
              />
            </div>
            <button className="boton primario" type="submit" style={{ marginTop: 20, width: '100%', justifyContent: 'center', height: 44 }} data-prueba="crear-proyecto">
              Crear y elegir fotos
            </button>
          </motion.form>
        </>
      )}
    </AnimatePresence>
  );
}

export function Inicio() {
  const [locales, setLocales] = useState<Proyecto[]>([]);
  const [nube, setNube] = useState<ProyectoNube[]>([]);
  const [filtro, setFiltro] = useState<EstadoProyecto | 'todos'>('todos');
  const [busqueda, setBusqueda] = useState('');
  const [nuevo, setNuevo] = useState(false);
  const [cargando, setCargando] = useState(true);

  const cargar = useCallback(async () => {
    setLocales(await listarLocales());
    if (await conectadoANube()) {
      try {
        setNube(await listarNube());
      } catch {
        setNube([]);
      }
    } else setNube([]);
    setCargando(false);
  }, []);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  const filas = useMemo<Fila[]>(() => {
    const m = new Map<string, Fila>();
    for (const p of locales) {
      const r = resumen(p);
      m.set(p.id, { id: p.id, titulo: p.titulo, cliente: p.cliente, estado: p.estado, actualizado: p.actualizado, pliegos: r.pliegos, fotos: r.fotos, local: true, nube: p.revisionServidor > 0 });
    }
    for (const n of nube) {
      const ex = m.get(n.id);
      const act = new Date(n.actualizado).getTime();
      if (ex) {
        ex.nube = true;
        ex.estado = act > ex.actualizado ? n.estado : ex.estado;
      } else
        m.set(n.id, {
          id: n.id,
          titulo: n.titulo,
          cliente: n.cliente_nombre ?? '',
          estado: n.estado,
          actualizado: act,
          pliegos: n.resumen?.pliegos ?? 0,
          fotos: n.resumen?.fotos ?? 0,
          local: false,
          nube: true,
        });
    }
    const q = busqueda.trim().toLowerCase();
    return [...m.values()]
      .filter((f) => filtro === 'todos' || f.estado === filtro)
      .filter((f) => !q || `${f.titulo} ${f.cliente}`.toLowerCase().includes(q))
      .sort((a, b) => b.actualizado - a.actualizado);
  }, [locales, nube, filtro, busqueda]);

  const abrir = async (f: Fila) => {
    if (!f.local) {
      const p = await descargarNube(f.id);
      await guardarLocal(p);
    }
    navegar(`/p/${f.id}`);
  };

  const borrar = async (f: Fila) => {
    if (!confirm(`¿Borrar «${f.titulo}»? ${f.nube ? 'Se borrará también de la nube y su enlace de revisión dejará de funcionar.' : ''}`)) return;
    if (f.local) await borrarLocal(f.id);
    if (f.nube) await borrarNube(f.id);
    await cargar();
  };

  const cuenta = (e: EstadoProyecto) => [...locales.map((p) => p.estado), ...nube.filter((n) => !locales.some((l) => l.id === n.id)).map((n) => n.estado)].filter((x) => x === e).length;

  return (
    <div className="inicio">
      <header className="cabecera">
        <div className="marca">
          <h1>
            Marcos Babiano <em>· álbumes</em>
          </h1>
        </div>
        <div className="espacio" />
        <a className="boton fantasma" href="/motor" onClick={(e) => (e.preventDefault(), navegar('/motor'))}>
          Banco del motor
        </a>
        <Acceso alCambiar={() => void cargar()} />
      </header>
      <main className="inicio-cuerpo">
        <div className="inicio-titulo">
          <div>
            <span className="etiqueta">Estudio</span>
            <h2>Proyectos</h2>
          </div>
          <button className="boton primario" style={{ height: 44, padding: '0 20px' }} onClick={() => setNuevo(true)} data-prueba="nuevo-proyecto">
            + Nuevo proyecto
          </button>
        </div>
        <div className="fila" style={{ gap: 10, flexWrap: 'wrap', marginBottom: 22 }}>
          <div className="chips">
            <button className="chip" aria-pressed={filtro === 'todos'} onClick={() => setFiltro('todos')}>
              Todos
            </button>
            {ESTADOS.map((s) => (
              <button key={s.valor} className="chip" aria-pressed={filtro === s.valor} onClick={() => setFiltro(s.valor)}>
                <span className="punto" style={{ background: s.color }} /> {s.texto} <span className="num" style={{ opacity: 0.6 }}>{cuenta(s.valor) || ''}</span>
              </button>
            ))}
          </div>
          <div style={{ flex: 1 }} />
          <input className="buscador" placeholder="Buscar por título o cliente" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
        </div>
        {!cargando && !filas.length && (
          <div className="vacio-inicio">
            <h3>{locales.length || nube.length ? 'Ningún proyecto con este filtro' : 'Tu primer álbum empieza aquí'}</h3>
            <p>Crea un proyecto, elige la carpeta de fotos de tu ordenador y el motor maquetará el álbum completo. Después lo ajustas a mano y lo envías al cliente.</p>
          </div>
        )}
        <div className="lista-proyectos">
          {filas.map((f, i) => {
            const est = ESTADOS.find((s) => s.valor === f.estado)!;
            return (
              <motion.article
                key={f.id}
                className="tarjeta-proyecto"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i, 10) * 0.03, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                onClick={() => void abrir(f)}
                data-prueba="proyecto"
              >
                <div className="portadilla" style={{ ['--tono' as string]: est.color }}>
                  <span>{f.titulo.slice(0, 1).toUpperCase()}</span>
                </div>
                <div className="tp-info">
                  <h3>{f.titulo}</h3>
                  <p>
                    {f.cliente || 'Sin cliente'} · {f.pliegos} pliegos · {f.fotos} fotos
                  </p>
                  <div className="fila" style={{ marginTop: 8 }}>
                    <span className="estado-chip" style={{ ['--c' as string]: est.color }}>
                      {est.texto}
                    </span>
                    <span className="ayuda" style={{ margin: 0 }}>
                      {f.nube ? 'En la nube' : 'Solo en este equipo'} · {new Date(f.actualizado).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}
                    </span>
                  </div>
                </div>
                <button
                  className="mini"
                  title="Borrar"
                  onClick={(e) => {
                    e.stopPropagation();
                    void borrar(f);
                  }}
                >
                  <Icono nombre="cerrar" tam={14} />
                </button>
              </motion.article>
            );
          })}
        </div>
      </main>
      <NuevoProyecto abierto={nuevo} cerrar={() => setNuevo(false)} />
    </div>
  );
}
