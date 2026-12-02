import { motion } from 'motion/react';
import { Fragment, memo, useMemo } from 'react';
import type { Formato, PliegoMaquetado } from '@/motor';
import { Deslizador, Icono, Segmentado } from '@/ui/controles';
import { useEval, type FotoApp, type Superposiciones } from './estado';
import { exportarValoraciones } from './exportar';
import { claseNota, nombreFamilia } from './textos';
import { VistaPliego } from './VistaPliego';

const Tarjeta = memo(function Tarjeta({
  pliego,
  indice,
  formato,
  fotos,
  superposiciones,
  voto,
  soloLectura,
}: {
  pliego: PliegoMaquetado;
  indice: number;
  formato: Formato;
  fotos: Map<string, FotoApp>;
  superposiciones: Superposiciones;
  voto: number;
  soloLectura: boolean;
}) {
  const abrir = useEval((s) => s.abrir);
  const votar = useEval((s) => s.votar);
  const bloquear = useEval((s) => s.alternarBloqueo);
  const d = pliego.diseno;
  const avisos = d.avisos.filter((a) => a.tipo === 'cara-cortada' || a.tipo === 'cara-pliegue' || a.tipo === 'baja-resolucion').length;
  const parar = (e: React.MouseEvent) => e.stopPropagation();
  return (
    <motion.article
      layout="position"
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1], delay: Math.min(indice, 12) * 0.025 }}
      className={`tarjeta ${pliego.bloqueado ? 'bloqueada' : ''}`}
      onClick={() => abrir(indice)}
      data-prueba="pliego"
    >
      <div className="marco">
        <VistaPliego diseno={d} formato={formato} fotos={fotos} superposiciones={superposiciones} />
      </div>
      <div className="pie">
        <span className="n">{indice + 1}</span>
        <div className="info">
          <b>{nombreFamilia(d.familia)}</b>
          <small>
            {pliego.fotos.length} {pliego.fotos.length === 1 ? 'foto' : 'fotos'}
            {avisos ? ` · ${avisos} ${avisos === 1 ? 'aviso' : 'avisos'}` : ''}
          </small>
        </div>
        <span className={`nota-pliego ${claseNota(d.total)}`} title="Puntuación del diseño">
          {(d.total * 100).toFixed(0)}
        </span>
        {!soloLectura && (
          <div className="acciones-tarjeta" onClick={parar}>
            <button className={`mini si ${voto === 1 ? 'activo' : ''}`} title="Me gusta" onClick={() => votar(pliego.id, 1)}>
              <Icono nombre="arriba" tam={15} />
            </button>
            <button className={`mini no ${voto === -1 ? 'activo' : ''}`} title="No me gusta" onClick={() => votar(pliego.id, -1)}>
              <Icono nombre="abajo" tam={15} />
            </button>
            <button className={`mini ${pliego.bloqueado ? 'activo' : ''}`} title={pliego.bloqueado ? 'Desbloquear' : 'Bloquear (se mantiene al regenerar)'} onClick={() => bloquear(indice)}>
              <Icono nombre={pliego.bloqueado ? 'candado' : 'abierto'} tam={15} />
            </button>
          </div>
        )}
      </div>
    </motion.article>
  );
});

function Metrica({ etiqueta, valor, sufijo }: { etiqueta: string; valor: string; sufijo?: string }) {
  return (
    <div className="metrica">
      <span className="etiqueta">{etiqueta}</span>
      <span className="valor">
        {valor}
        {sufijo && <small>{sufijo}</small>}
      </span>
    </div>
  );
}

export function Rejilla() {
  const resultadoActual = useEval((s) => s.resultado);
  const referencia = useEval((s) => s.referencia);
  const verReferencia = useEval((s) => s.verReferencia);
  const setVerReferencia = useEval((s) => s.setVerReferencia);
  const fijarReferencia = useEval((s) => s.fijarReferencia);
  const configActual = useEval((s) => s.config);
  const fotosLista = useEval((s) => s.fotos);
  const sup = useEval((s) => s.superposiciones);
  const alternarSup = useEval((s) => s.alternarSuperposicion);
  const valoraciones = useEval((s) => s.valoraciones);
  const columnas = useEval((s) => s.columnas);
  const setColumnas = useEval((s) => s.setColumnas);
  const generando = useEval((s) => s.generando);

  const mostrandoA = verReferencia && !!referencia;
  const resultado = mostrandoA ? referencia!.resultado : resultadoActual;
  const formato = mostrandoA ? referencia!.config.formato : configActual.formato;
  const fotos = useMemo(() => new Map(fotosLista.map((f) => [f.id, f])), [fotosLista]);
  const nombresCap = useMemo(() => {
    const m = new Map<string, string>();
    for (const f of fotosLista) if (f.carpeta) m.set(`c:${f.carpeta}`, f.carpeta.replace(/^\d+[\s._-]*/, ''));
    return m;
  }, [fotosLista]);

  if (!resultado) return null;
  const m = resultado.metricas;
  const votos = Object.values(valoraciones);
  const positivos = votos.filter((v) => v.voto === 1).length;
  const negativos = votos.filter((v) => v.voto === -1).length;
  const hayCapitulos = new Set(resultado.pliegos.map((p) => p.capituloId)).size > 1;

  const chips: [keyof Superposiciones, string, string][] = [
    ['pliegue', 'Pliegue', '#b3634a'],
    ['caras', 'Caras', '#7fb35a'],
    ['seguridad', 'Zona segura', '#7d8a5f'],
    ['recorte', 'Recorte', '#8c6a4f'],
  ];

  return (
    <>
      <div className="barra">
        <div className="metricas">
          <Metrica etiqueta="Puntuación" valor={(m.puntuacionMedia * 100).toFixed(1)} />
          <Metrica etiqueta="Pliegos" valor={String(resultado.pliegos.length)} />
          <Metrica etiqueta="Fotos" valor={String(m.fotosColocadas)} sufijo={resultado.descartadas.length ? `/${m.fotosColocadas + resultado.descartadas.length}` : undefined} />
          <Metrica etiqueta="Recorte medio" valor={(m.recorteMedio * 100).toFixed(1)} sufijo="%" />
          <Metrica etiqueta="Caras en riesgo" valor={String(m.carasEnRiesgo)} />
          <Metrica etiqueta="Tiempo" valor={(m.milisegundos / 1000).toFixed(1)} sufijo="s" />
          <Metrica etiqueta="Me gusta · No" valor={`${positivos} · ${negativos}`} />
        </div>
        <div style={{ flex: 1 }} />
        <div className="chips">
          {chips.map(([k, t, c]) => (
            <button key={k} className="chip" aria-pressed={sup[k]} onClick={() => alternarSup(k)}>
              <span className="punto" style={{ background: c }} /> {t}
            </button>
          ))}
        </div>
        <div style={{ width: 130 }}>
          <Deslizador texto="Tamaño" valor={5 - columnas} min={1} max={4} formato={() => ''} onChange={(v) => setColumnas(5 - v)} />
        </div>
        <div className="fila" style={{ gap: 6 }}>
          {referencia ? (
            <Segmentado
              opciones={[
                { valor: 'A', texto: 'A' },
                { valor: 'B', texto: 'Actual' },
              ]}
              valor={mostrandoA ? 'A' : 'B'}
              onChange={(v) => setVerReferencia(v === 'A')}
            />
          ) : null}
          <button className="boton" title="Guarda este resultado como referencia A para comparar" onClick={fijarReferencia}>
            <Icono nombre="ab" /> {referencia ? 'Fijar A de nuevo' : 'Fijar como A'}
          </button>
          <button className="boton" onClick={exportarValoraciones} title="Descarga tus valoraciones (sin imágenes)">
            <Icono nombre="descargar" /> Valoraciones
          </button>
        </div>
      </div>
      {resultado.avisos.length > 0 && <div className="avisos-album">{resultado.avisos.join(' ')}</div>}
      <div className="rejilla" style={{ gridTemplateColumns: `repeat(${columnas}, minmax(0, 1fr))`, opacity: generando ? 0.55 : 1, transition: 'opacity .3s' }}>
        {resultado.pliegos.map((p, i) => (
          <Fragment key={p.id}>
            {hayCapitulos && (i === 0 || resultado.pliegos[i - 1]!.capituloId !== p.capituloId) && (
              <div className="capitulo-titulo">
                <h3>{nombresCap.get(p.capituloId) ?? p.capituloId.replace(/^m:/, 'Momento ')}</h3>
                <span>{resultado.pliegos.filter((x) => x.capituloId === p.capituloId).length} pliegos</span>
              </div>
            )}
            <Tarjeta
              pliego={p}
              indice={i}
              formato={formato}
              fotos={fotos}
              superposiciones={sup}
              voto={valoraciones[p.id]?.voto ?? 0}
              soloLectura={mostrandoA}
            />
          </Fragment>
        ))}
      </div>
    </>
  );
}
