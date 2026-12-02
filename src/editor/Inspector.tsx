import { useEffect } from 'react';
import { Deslizador, Icono, Segmentado } from '@/ui/controles';
import { useEditor } from './estado';
import { MiniPliego } from './MiniPliego';
import { elementosDesdeDiseno, zoomEncuadre, type ElemFoto, type ElemTexto } from './modelo';

const FONDOS = ['#ffffff', '#f6f1ea', '#e9dccd', '#d9cbb8', '#b89576', '#8c6a4f', '#2a241f', '#111111'];

export function Inspector({ libre, setLibre }: { libre: boolean; setLibre: (v: boolean) => void }) {
  const proyecto = useEditor((s) => s.proyecto)!;
  const actual = useEditor((s) => s.actual);
  const seleccion = useEditor((s) => s.seleccion);
  const alternativas = useEditor((s) => s.alternativas);
  const medios = useEditor((s) => s.medios);
  const ed = useEditor.getState;
  const pliego = proyecto.pliegos[actual];

  useEffect(() => {
    if (pliego && alternativas?.pliegoId !== pliego.id) useEditor.setState({ alternativas: null });
  }, [pliego, alternativas?.pliegoId]);

  if (!pliego) return <aside className="inspector" />;
  const sel = pliego.elementos.find((e) => e.id === seleccion);

  return (
    <aside className="inspector">
      {sel?.tipo === 'foto' && <InspectorFoto e={sel} i={actual} libre={libre} setLibre={setLibre} />}
      {sel?.tipo === 'texto' && <InspectorTexto e={sel} i={actual} />}
      {!sel && (
        <>
          <section className="bloque">
            <span className="etiqueta">Pliego {actual + 1}</span>
            <div className="fila" style={{ flexWrap: 'wrap', gap: 6 }}>
              <button className="boton" onClick={() => void ed().cargarAlternativas(actual)} title="A">
                <Icono nombre="rejilla" /> Alternativas
              </button>
              <button className="boton" onClick={() => void ed().recomponer(actual)} disabled={pliego.bloqueado} title="R">
                <Icono nombre="recargar" /> Recomponer
              </button>
              <button className={`boton ${pliego.bloqueado ? 'arcilla' : ''}`} onClick={() => ed().alternarBloqueo(actual)} title="L">
                <Icono nombre={pliego.bloqueado ? 'candado' : 'abierto'} /> {pliego.bloqueado ? 'Bloqueado' : 'Bloquear'}
              </button>
            </div>
            <div className="fila" style={{ flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
              <button className="boton" onClick={() => ed().anadirTexto(actual)} title="T">
                T&nbsp; Texto
              </button>
              <button className="boton" onClick={() => ed().anadirHueco(actual)}>
                ▭&nbsp; Hueco
              </button>
              <button className="boton" onClick={() => ed().duplicarPliego(actual)}>
                Duplicar
              </button>
              <button className="boton" onClick={() => ed().borrarPliego(actual)}>
                Borrar
              </button>
            </div>
          </section>
          <section className="bloque">
            <span className="etiqueta">Fondo</span>
            <div className="paleta">
              {FONDOS.map((c) => (
                <button key={c} className={`muestra ${pliego.fondo === c ? 'activa' : ''}`} style={{ background: c }} onClick={() => ed().setFondo(actual, c)} aria-label={`Fondo ${c}`} />
              ))}
              <label className="muestra libre" title="Otro color">
                <input type="color" value={pliego.fondo} onChange={(e) => ed().setFondo(actual, e.target.value)} />
              </label>
            </div>
          </section>
          <section className="bloque">
            <Segmentado
              opciones={[
                { valor: 'normal', texto: 'Encuadrar' },
                { valor: 'libre', texto: 'Modo libre' },
              ]}
              valor={libre ? 'libre' : 'normal'}
              onChange={(v) => setLibre(v === 'libre')}
            />
            <p className="ayuda">
              {libre ? 'Mueve y redimensiona los huecos; se ajustan a márgenes, pliegue y otros huecos.' : 'Arrastra dentro de una foto para reencuadrar; rueda para zoom; ⠿ para intercambiar.'}
            </p>
          </section>
          {alternativas && alternativas.pliegoId === pliego.id && (
            <section className="bloque">
              <span className="etiqueta">Alternativas</span>
              <div className="alternativas">
                {alternativas.disenos.map((d, k) => (
                  <button key={d.esquemaId} className="alternativa" onClick={() => ed().aplicarAlternativa(actual, d)} data-prueba="alternativa">
                    <MiniPliego formato={proyecto.formato} medios={medios} elementos={elementosDesdeDiseno(d)} pliego={{ ...pliego, elementos: [] }} />
                    <small>
                      <span>{k + 1}</span>
                      <span className="num">{Math.round(d.total * 100)}</span>
                    </small>
                  </button>
                ))}
                {!alternativas.disenos.length && <p className="ayuda">Este pliego no tiene fotos.</p>}
              </div>
            </section>
          )}
        </>
      )}
    </aside>
  );
}

function InspectorFoto({ e, i, libre, setLibre }: { e: ElemFoto; i: number; libre: boolean; setLibre: (v: boolean) => void }) {
  const proyecto = useEditor((s) => s.proyecto)!;
  const ed = useEditor.getState;
  const f = proyecto.fotos.find((x) => x.id === e.fotoId);
  const zoom = 1 / Math.max(e.encuadre.w, e.encuadre.h);
  const ppp = f ? (f.ancho * e.encuadre.w) / (e.w / 25.4) : 0;
  return (
    <>
      <section className="bloque">
        <span className="etiqueta">Foto</span>
        <div style={{ fontFamily: 'var(--serif)', fontSize: 17, wordBreak: 'break-all' }}>{f?.nombre ?? 'Hueco vacío'}</div>
        {f && (
          <p className="ayuda" style={{ color: ppp < 150 ? 'var(--teja)' : undefined }}>
            {f.ancho}×{f.alto} px · {Math.round(ppp)} ppp efectivos · {Math.round(e.w)}×{Math.round(e.h)} mm
          </p>
        )}
      </section>
      {f && (
        <section className="bloque">
          <Deslizador
            texto="Zoom"
            valor={Math.round(zoom * 100)}
            min={100}
            max={400}
            formato={(v) => `${v} %`}
            onChange={(v) => {
              const factor = 1 / (v / 100) / Math.max(e.encuadre.w, e.encuadre.h);
              ed().actualizarElemento(i, e.id, { encuadre: zoomEncuadre(e.encuadre, factor) }, `zoom-${e.id}`);
            }}
          />
          <Deslizador texto="Giro" valor={e.giro} min={-180} max={180} formato={(v) => `${v}°`} onChange={(v) => ed().actualizarElemento(i, e.id, { giro: v }, `giro-${e.id}`)} />
          <Deslizador texto="Borde" valor={e.borde} min={0} max={12} paso={0.5} formato={(v) => `${v} mm`} onChange={(v) => ed().actualizarElemento(i, e.id, { borde: v }, `borde-${e.id}`)} />
          {e.borde > 0 && (
            <label className="fila" style={{ marginTop: 8, fontSize: 13 }}>
              Color del borde <input type="color" value={e.colorBorde} onChange={(ev) => ed().actualizarElemento(i, e.id, { colorBorde: ev.target.value }, `cborde-${e.id}`)} />
            </label>
          )}
        </section>
      )}
      <section className="bloque">
        <div className="fila" style={{ flexWrap: 'wrap', gap: 6 }}>
          <button className={`boton ${libre ? 'arcilla' : ''}`} onClick={() => setLibre(!libre)} title="F">
            Modo libre
          </button>
          <button className="boton" onClick={() => ed().traerAlFrente(i, e.id)}>
            Al frente
          </button>
          {f && (
            <button className="boton" onClick={() => ed().vaciarHueco(i, e.id)}>
              Vaciar hueco
            </button>
          )}
          <button className="boton" onClick={() => void ed().quitarFoto(i, e.id)} title="Supr">
            Quitar y recomponer
          </button>
        </div>
      </section>
    </>
  );
}

function InspectorTexto({ e, i }: { e: ElemTexto; i: number }) {
  const ed = useEditor.getState;
  const act = (c: Partial<ElemTexto>, clave?: string) => ed().actualizarElemento(i, e.id, c, clave);
  return (
    <>
      <section className="bloque">
        <span className="etiqueta">Texto</span>
        <textarea value={e.texto} onChange={(ev) => act({ texto: ev.target.value }, `texto-${e.id}`)} />
      </section>
      <section className="bloque">
        <Segmentado
          opciones={[
            { valor: 'serif', texto: 'Fraunces' },
            { valor: 'sans', texto: 'Instrument' },
          ]}
          valor={e.fuente}
          onChange={(v) => act({ fuente: v })}
        />
        <div style={{ marginTop: 10 }}>
          <Segmentado
            opciones={[
              { valor: 'left', texto: 'Izq.' },
              { valor: 'center', texto: 'Centro' },
              { valor: 'right', texto: 'Dcha.' },
            ]}
            valor={e.alinear}
            onChange={(v) => act({ alinear: v })}
          />
        </div>
        <div style={{ marginTop: 10 }}>
          <Deslizador texto="Tamaño" valor={e.tamano} min={8} max={120} formato={(v) => `${v} pt`} onChange={(v) => act({ tamano: v }, `tam-${e.id}`)} />
          <Deslizador texto="Giro" valor={e.giro} min={-180} max={180} formato={(v) => `${v}°`} onChange={(v) => act({ giro: v }, `giro-${e.id}`)} />
        </div>
        <div className="fila" style={{ marginTop: 10 }}>
          <label className="fila" style={{ fontSize: 13 }}>
            Color <input type="color" value={e.color} onChange={(ev) => act({ color: ev.target.value }, `color-${e.id}`)} />
          </label>
          <button className={`boton ${e.cursiva ? 'arcilla' : ''}`} onClick={() => act({ cursiva: !e.cursiva })}>
            <i>Cursiva</i>
          </button>
          <button className="boton" onClick={() => ed().borrarElemento(i, e.id)}>
            Borrar
          </button>
        </div>
      </section>
    </>
  );
}
