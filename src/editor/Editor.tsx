import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { Icono } from '@/ui/controles';
import { navegar } from '@/ruta';
import { useEditor } from './estado';
import { Inspector } from './Inspector';
import { Lienzo } from './Lienzo';
import { DialogoMaquetar } from './Maquetar';
import { ESTADOS, type EstadoProyecto } from './modelo';
import { BotonImportar, PanelFotos } from './PanelFotos';
import { PanelRevision } from './Revision';
import { Tira, VistaGeneral } from './Tira';

function IndicadorGuardado() {
  const guardado = useEditor((s) => s.guardado);
  const nube = useEditor((s) => s.nube);
  const error = useEditor((s) => s.errorNube);
  const texto =
    guardado === 'error'
      ? 'Error al guardar'
      : nube === 'sincronizado'
        ? 'Guardado en la nube'
        : nube === 'sincronizando'
          ? 'Sincronizando…'
          : nube === 'conflicto'
            ? 'Conflicto con la nube'
            : nube === 'error'
              ? 'Sin conexión · guardado local'
              : guardado === 'guardado'
                ? 'Guardado en este equipo'
                : 'Guardando…';
  const color = guardado === 'error' || nube === 'conflicto' ? 'var(--teja)' : nube === 'sincronizado' ? 'var(--oliva)' : 'var(--tinta-3)';
  return (
    <span className="indicador" title={error ?? ''} data-prueba="guardado">
      <span className="punto" style={{ background: color }} /> {texto}
    </span>
  );
}

export function Editor() {
  const proyecto = useEditor((s) => s.proyecto);
  const actual = useEditor((s) => s.actual);
  const vista = useEditor((s) => s.vista);
  const pasado = useEditor((s) => s.pasado.length);
  const futuro = useEditor((s) => s.futuro.length);
  const trabajando = useEditor((s) => s.trabajando);
  const aviso = useEditor((s) => s.aviso);
  const ed = useEditor.getState;
  const [libre, setLibre] = useState(false);
  const [guias, setGuias] = useState(true);
  const [maquetar, setMaquetar] = useState(false);
  const [revision, setRevision] = useState(false);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return;
      const s = ed();
      const p = s.proyecto;
      if (!p) return;
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      if (mod && k === 'z') {
        e.preventDefault();
        if (e.shiftKey) s.rehacer();
        else s.deshacer();
        return;
      }
      if (mod && k === 'y') {
        e.preventDefault();
        s.rehacer();
        return;
      }
      if (mod) return;
      const sel = p.pliegos[s.actual]?.elementos.find((x) => x.id === s.seleccion);
      if (k === 'arrowright' && !sel) s.irA(s.actual + 1);
      else if (k === 'arrowleft' && !sel) s.irA(s.actual - 1);
      else if (k === 'g') s.setVista(s.vista === 'general' ? 'pliego' : 'general');
      else if (k === 't') s.anadirTexto(s.actual);
      else if (k === 'a') void s.cargarAlternativas(s.actual);
      else if (k === 'r') void s.recomponer(s.actual);
      else if (k === 'l') s.alternarBloqueo(s.actual);
      else if (k === 'f') setLibre((v) => !v);
      else if (k === 'escape') s.seleccionar(null);
      else if ((k === 'delete' || k === 'backspace') && sel) {
        if (sel.tipo === 'foto') void s.quitarFoto(s.actual, sel.id);
        else s.borrarElemento(s.actual, sel.id);
      } else if ((k === '+' || k === '=') && sel?.tipo === 'foto') {
        import('./modelo').then(({ zoomEncuadre }) => s.actualizarElemento(s.actual, sel.id, { encuadre: zoomEncuadre(sel.encuadre, 0.9) }, `zoom-${sel.id}`));
      } else if (k === '-' && sel?.tipo === 'foto') {
        import('./modelo').then(({ zoomEncuadre }) => s.actualizarElemento(s.actual, sel.id, { encuadre: zoomEncuadre(sel.encuadre, 1.1) }, `zoom-${sel.id}`));
      } else if ((k === '[' || k === ']') && sel) {
        s.actualizarElemento(s.actual, sel.id, { giro: (sel.giro + (k === ']' ? 90 : -90) + 540) % 360 - 180 });
      } else if (libre && sel && k.startsWith('arrow')) {
        const paso = e.shiftKey ? 5 : 1;
        const d = { arrowleft: [-paso, 0], arrowright: [paso, 0], arrowup: [0, -paso], arrowdown: [0, paso] }[k] ?? [0, 0];
        s.moverElemento(s.actual, sel.id, { x: sel.x + d[0]!, y: sel.y + d[1]!, w: sel.w, h: sel.h }, `flecha-${sel.id}`);
      } else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [ed, libre]);

  if (!proyecto) return null;
  const pliego = proyecto.pliegos[actual];

  return (
    <div className="editor">
      <header className="barra-editor">
        <button className="boton icono fantasma" onClick={() => navegar('/')} title="Proyectos">
          <Icono nombre="izq" />
        </button>
        <input
          className="titulo-proyecto"
          value={proyecto.titulo}
          onChange={(e) => ed().cambiar((b) => void (b.titulo = e.target.value), 'titulo')}
          aria-label="Título del proyecto"
        />
        <select
          className="selector estado"
          value={proyecto.estado}
          onChange={(e) => {
            const estado = e.target.value as EstadoProyecto;
            ed().cambiar((b) => void (b.estado = estado));
          }}
          style={{ borderColor: ESTADOS.find((x) => x.valor === proyecto.estado)?.color }}
          aria-label="Estado"
        >
          {ESTADOS.map((s) => (
            <option key={s.valor} value={s.valor}>
              {s.texto}
            </option>
          ))}
        </select>
        <IndicadorGuardado />
        <div style={{ flex: 1 }} />
        <button className="boton icono fantasma" disabled={!pasado} onClick={() => ed().deshacer()} title="Deshacer (⌘Z)">
          ↶
        </button>
        <button className="boton icono fantasma" disabled={!futuro} onClick={() => ed().rehacer()} title="Rehacer (⇧⌘Z)">
          ↷
        </button>
        <div className="separador" />
        <button className={`boton ${vista === 'general' ? 'primario' : ''}`} onClick={() => ed().setVista(vista === 'general' ? 'pliego' : 'general')} title="Vista general (G)">
          <Icono nombre="rejilla" /> Vista general
        </button>
        <button className={`boton ${guias ? '' : 'fantasma'}`} onClick={() => setGuias(!guias)} title="Guías de pliegue y zona segura">
          <Icono nombre="ojo" /> Guías
        </button>
        <button className="boton arcilla" onClick={() => setMaquetar(true)} disabled={!proyecto.fotos.length} data-prueba="abrir-maquetar">
          <Icono nombre="chispa" /> Maquetar
        </button>
        <button className="boton primario" onClick={() => setRevision(true)} data-prueba="abrir-revision">
          Enviar a revisión
        </button>
      </header>
      <div className="cuerpo-editor">
        <PanelFotos />
        <main className="escenario-editor">
          {vista === 'general' ? (
            <VistaGeneral />
          ) : pliego ? (
            <div className="zona-lienzo">
              <AnimatePresence mode="wait">
                <motion.div key={pliego.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.22 }}>
                  <Lienzo pliego={pliego} indice={actual} formato={proyecto.formato} libre={libre} guias={guias} />
                </motion.div>
              </AnimatePresence>
              <div className="pie-lienzo">
                <button className="boton icono fantasma" onClick={() => ed().irA(actual - 1)} disabled={actual === 0}>
                  <Icono nombre="izq" />
                </button>
                <span className="num">
                  Pliego {actual + 1} <span style={{ color: 'var(--tinta-3)' }}>de {proyecto.pliegos.length}</span>
                </span>
                <button className="boton icono fantasma" onClick={() => ed().irA(actual + 1)} disabled={actual >= proyecto.pliegos.length - 1}>
                  <Icono nombre="der" />
                </button>
              </div>
            </div>
          ) : (
            <div className="vacio-editor">
              <h2>Empieza por las fotos</h2>
              <p>Añade la carpeta de la sesión y pulsa «Maquetar» para generar el álbum completo, o crea pliegos a mano.</p>
              <div className="fila" style={{ justifyContent: 'center' }}>
                {proyecto.fotos.length ? (
                  <button className="boton arcilla" onClick={() => setMaquetar(true)}>
                    <Icono nombre="chispa" /> Maquetar {proyecto.fotos.length} fotos
                  </button>
                ) : (
                  <BotonImportar texto="Elegir carpeta de fotos" primario />
                )}
                <button className="boton" onClick={() => ed().anadirPliego(-1)}>
                  Pliego en blanco
                </button>
              </div>
            </div>
          )}
          {trabajando && (
            <div className="cargando">
              <div className="fila" style={{ flexDirection: 'column', gap: 12 }}>
                <div className="girando" />
                <span className="ayuda">{trabajando}</span>
              </div>
            </div>
          )}
        </main>
        <Inspector libre={libre} setLibre={setLibre} />
      </div>
      {vista === 'pliego' && proyecto.pliegos.length > 0 && <Tira />}
      <AnimatePresence>
        {aviso && (
          <motion.div className="tostada" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }} onClick={() => ed().avisar(null)}>
            {aviso}
          </motion.div>
        )}
      </AnimatePresence>
      <DialogoMaquetar key={maquetar ? "abierto" : "cerrado"} abierto={maquetar} cerrar={() => setMaquetar(false)} />
      <PanelRevision abierto={revision} cerrar={() => setRevision(false)} />
    </div>
  );
}
