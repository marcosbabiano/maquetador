import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo } from 'react';
import { Icono } from '@/ui/controles';
import { useEval } from './estado';
import { claseNota, CRITERIOS, nombreFamilia } from './textos';
import { VistaPliego } from './VistaPliego';

export function Detalle() {
  const abierto = useEval((s) => s.abierto);
  const abrir = useEval((s) => s.abrir);
  const resultado = useEval((s) => s.resultado);
  const config = useEval((s) => s.config);
  const fotosLista = useEval((s) => s.fotos);
  const sup = useEval((s) => s.superposiciones);
  const elegir = useEval((s) => s.elegirAlternativa);
  const bloquear = useEval((s) => s.alternarBloqueo);
  const votar = useEval((s) => s.votar);
  const anotar = useEval((s) => s.anotar);
  const valoraciones = useEval((s) => s.valoraciones);
  const fotos = useMemo(() => new Map(fotosLista.map((f) => [f.id, f])), [fotosLista]);

  const total = resultado?.pliegos.length ?? 0;
  const pliego = abierto != null ? resultado?.pliegos[abierto] : undefined;

  useEffect(() => {
    if (abierto == null || !pliego) return;
    const tecla = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'TEXTAREA') {
        if (e.key === 'Escape') (e.target as HTMLElement).blur();
        return;
      }
      if (e.key === 'Escape') abrir(null);
      else if (e.key === 'ArrowRight' && abierto < total - 1) abrir(abierto + 1);
      else if (e.key === 'ArrowLeft' && abierto > 0) abrir(abierto - 1);
      else if (e.key.toLowerCase() === 'l') bloquear(abierto);
      else if (e.key === '+' || e.key.toLowerCase() === 'q') votar(pliego.id, 1);
      else if (e.key === '-' || e.key.toLowerCase() === 'w') votar(pliego.id, -1);
      else if (/^[1-8]$/.test(e.key)) {
        const k = Number(e.key) - 1;
        if (pliego.alternativas[k]) elegir(abierto, k);
      } else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [abierto, pliego, total, abrir, bloquear, votar, elegir]);

  const v = pliego ? valoraciones[pliego.id] : undefined;
  const d = pliego?.diseno;

  return (
    <AnimatePresence>
      {pliego && d && abierto != null && (
        <>
          <motion.div className="velo" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => abrir(null)} />
          <motion.div
            className="detalle"
            role="dialog"
            aria-label={`Pliego ${abierto + 1}`}
            initial={{ opacity: 0, scale: 0.97, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 10 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="escenario">
              <div className="arriba">
                <button className="boton icono" disabled={abierto === 0} onClick={() => abrir(abierto - 1)} title="Anterior (←)">
                  <Icono nombre="izq" />
                </button>
                <button className="boton icono" disabled={abierto === total - 1} onClick={() => abrir(abierto + 1)} title="Siguiente (→)">
                  <Icono nombre="der" />
                </button>
                <span className="num" style={{ fontSize: 20, marginLeft: 6 }}>
                  {abierto + 1} <span style={{ color: 'var(--tinta-3)', fontSize: 15 }}>/ {total}</span>
                </span>
                <div style={{ flex: 1 }} />
                <span className="ayuda" style={{ margin: 0 }}>
                  <kbd>←</kbd> <kbd>→</kbd> navegar · <kbd>1</kbd>–<kbd>8</kbd> alternativa · <kbd>L</kbd> bloquear · <kbd>Q</kbd>/<kbd>W</kbd> valorar
                </span>
                <button className="boton icono fantasma" onClick={() => abrir(null)} title="Cerrar (Esc)">
                  <Icono nombre="cerrar" />
                </button>
              </div>
              <div className="centro">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={`${pliego.id}-${d.esquemaId}`}
                    className="marco"
                    initial={{ opacity: 0, scale: 0.985 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.985 }}
                    transition={{ duration: 0.25 }}
                    style={{ maxWidth: `min(100%, calc((100vh - 200px) * ${(config.formato.anchoPagina * 2) / config.formato.alto}))` }}
                  >
                    <VistaPliego diseno={d} formato={config.formato} fotos={fotos} superposiciones={sup} calidad="vista" />
                  </motion.div>
                </AnimatePresence>
              </div>
              <div className="abajo">
                {d.huecos.map((h) => {
                  const f = fotos.get(h.fotoId);
                  return (
                    <span key={h.id} className="ayuda" style={{ margin: 0, fontSize: 11.5 }}>
                      {f?.nombre}
                      {f?.meta?.valoracion ? ` ★${f.meta.valoracion}` : ''}
                    </span>
                  );
                })}
              </div>
            </div>
            <aside className="panel">
              <div className="fila" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <span className="etiqueta">Pliego {abierto + 1}</span>
                  <h2>{nombreFamilia(d.familia)}</h2>
                </div>
                <span className={`nota-pliego ${claseNota(d.total)}`} style={{ height: 32, fontSize: 18, minWidth: 54 }}>
                  {(d.total * 100).toFixed(0)}
                </span>
              </div>

              <div style={{ margin: '18px 0 6px' }}>
                {CRITERIOS.map((c, i) => (
                  <div key={c.clave} className="criterio" title={c.ayuda}>
                    <span>{c.nombre}</span>
                    <div className="barra-c">
                      <motion.div
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: d.desglose[c.clave] }}
                        transition={{ duration: 0.5, delay: i * 0.03, ease: [0.22, 1, 0.36, 1] }}
                        style={{ background: d.desglose[c.clave] < 0.6 ? 'var(--teja)' : undefined }}
                      />
                    </div>
                    <output>{Math.round(d.desglose[c.clave] * 100)}</output>
                  </div>
                ))}
              </div>

              {d.avisos.length > 0 && (
                <div style={{ marginTop: 14 }}>
                  {[...new Map(d.avisos.map((a) => [a.tipo + a.fotoId, a])).values()].map((a, i) => (
                    <div key={i} className="aviso">
                      <span>●</span>
                      <span>
                        {a.detalle}
                        {a.fotoId ? ` · ${fotos.get(a.fotoId)?.nombre ?? ''}` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="fila" style={{ marginTop: 18 }}>
                <button className={`boton ${v?.voto === 1 ? 'arcilla' : ''}`} onClick={() => votar(pliego.id, 1)}>
                  <Icono nombre="arriba" /> Me gusta
                </button>
                <button className={`boton ${v?.voto === -1 ? 'primario' : ''}`} onClick={() => votar(pliego.id, -1)}>
                  <Icono nombre="abajo" /> No
                </button>
                <button className={`boton icono ${pliego.bloqueado ? 'arcilla' : ''}`} title="Bloquear (L)" onClick={() => bloquear(abierto)}>
                  <Icono nombre={pliego.bloqueado ? 'candado' : 'abierto'} />
                </button>
              </div>
              <textarea
                style={{ marginTop: 10 }}
                placeholder="¿Qué cambiarías? (p. ej. «la protagonista debería ir a sangre»)"
                value={v?.nota ?? ''}
                onChange={(e) => anotar(pliego.id, e.target.value)}
              />

              <div style={{ marginTop: 20 }}>
                <span className="etiqueta">Alternativas</span>
                <div className="alternativas" style={{ marginTop: 10 }}>
                  {pliego.alternativas.map((a, k) => (
                    <button key={a.esquemaId} className={`alternativa ${a.esquemaId === d.esquemaId ? 'actual' : ''}`} onClick={() => elegir(abierto, k)}>
                      <VistaPliego diseno={a} formato={config.formato} fotos={fotos} />
                      <small>
                        <span>
                          {k + 1} · {nombreFamilia(a.familia).split(' · ')[0]}
                        </span>
                        <span className="num">{(a.total * 100).toFixed(0)}</span>
                      </small>
                    </button>
                  ))}
                </div>
              </div>
            </aside>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
