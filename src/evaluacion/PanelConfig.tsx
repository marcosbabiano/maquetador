import { useMemo, useRef, useState } from 'react';
import type { Formato, NombreEstilo, Pesos } from '@/motor';
import { Deslizador, Icono, Interruptor, Segmentado } from '@/ui/controles';
import { desdeInput, elegirCarpeta, soportaCarpetas } from '@/analisis/fuente';
import { fotosParaMotor, useEval } from './estado';
import { CRITERIOS, NOMBRE_PESO } from './textos';

const FORMATOS: { id: string; texto: string; f: Formato }[] = [
  { id: '30x30', texto: '30 × 30', f: { anchoPagina: 300, alto: 300, sangrado: 3, zonaSegura: 8, zonaPliegue: 12 } },
  { id: '30x20', texto: '30 × 20', f: { anchoPagina: 300, alto: 200, sangrado: 3, zonaSegura: 8, zonaPliegue: 10 } },
  { id: '25x25', texto: '25 × 25', f: { anchoPagina: 250, alto: 250, sangrado: 3, zonaSegura: 8, zonaPliegue: 10 } },
  { id: '20x30', texto: '20 × 30', f: { anchoPagina: 200, alto: 300, sangrado: 3, zonaSegura: 8, zonaPliegue: 10 } },
];

export function BotonCarpeta({ grande = false }: { grande?: boolean }) {
  const cargar = useEval((s) => s.cargar);
  const input = useRef<HTMLInputElement>(null);
  const abrir = async () => {
    if (soportaCarpetas) {
      const r = await elegirCarpeta();
      if (r) cargar(r.nombre, r.archivos);
    } else input.current?.click();
  };
  return (
    <>
      <button className={`boton ${grande ? 'primario' : ''}`} style={grande ? { height: 46, padding: '0 22px', fontSize: 14.5 } : undefined} onClick={abrir}>
        <Icono nombre="carpeta" tam={grande ? 18 : 16} /> {grande ? 'Elegir carpeta de la boda' : 'Cambiar carpeta'}
      </button>
      <input
        ref={input}
        type="file"
        hidden
        multiple
        webkitdirectory=""
        data-prueba="entrada-carpeta"
        onChange={(e) => {
          if (e.target.files?.length) {
            const lista = desdeInput(e.target.files);
            const raiz = (e.target.files[0] as File & { webkitRelativePath?: string }).webkitRelativePath?.split('/')[0] ?? 'Fotos';
            cargar(raiz, lista);
          }
        }}
      />
    </>
  );
}

export function PanelConfig() {
  const config = useEval((s) => s.config);
  const setConfig = useEval((s) => s.setConfig);
  const setPeso = useEval((s) => s.setPeso);
  const fotos = useEval((s) => s.fotos);
  const progreso = useEval((s) => s.progreso);
  const carpeta = useEval((s) => s.carpeta);
  const generar = useEval((s) => s.generar);
  const generando = useEval((s) => s.generando);
  const resultado = useEval((s) => s.resultado);
  const [verPesos, setVerPesos] = useState(false);

  const listas = fotos.filter((f) => f.estado === 'lista').length;
  const capitulos = useMemo(() => fotosParaMotor(fotos, config).capitulos, [fotos, config]);
  const bloqueados = resultado?.pliegos.filter((p) => p.bloqueado).length ?? 0;
  const formatoActual = FORMATOS.find((f) => f.f.anchoPagina === config.formato.anchoPagina && f.f.alto === config.formato.alto)?.id ?? 'libre';
  const porCap = useMemo(() => {
    const m = new Map<string, number>();
    resultado?.pliegos.forEach((p) => m.set(p.capituloId, (m.get(p.capituloId) ?? 0) + 1));
    return m;
  }, [resultado]);

  return (
    <aside className="lateral">
      <section className="bloque">
        <span className="etiqueta">Fotos</span>
        <div className="fila" style={{ justifyContent: 'space-between' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontFamily: 'var(--serif)', fontSize: 19, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{carpeta}</div>
            <div className="ayuda" style={{ marginTop: 0 }}>
              {listas} de {fotos.length} analizadas{progreso?.desdeCache ? ` · ${progreso.desdeCache} desde caché` : ''}
            </div>
          </div>
        </div>
        {progreso && progreso.hechas < progreso.total && (
          <div className="progreso">
            <div style={{ width: `${(progreso.hechas / Math.max(1, progreso.total)) * 100}%` }} />
          </div>
        )}
        <div className="fila" style={{ marginTop: 12 }}>
          <BotonCarpeta />
        </div>
      </section>

      <section className="bloque">
        <span className="etiqueta">Pliegos</span>
        <Deslizador texto="Número de pliegos" valor={config.pliegos} min={5} max={60} onChange={(v) => setConfig({ pliegos: v })} />
        <p className="ayuda">
          {listas ? `${(listas / config.pliegos).toFixed(1)} fotos por pliego de media` : ' '}
          {bloqueados ? ` · ${bloqueados} bloqueados` : ''}
        </p>
        <div style={{ marginTop: 12 }}>
          <Segmentado
            opciones={[
              { valor: 'todas', texto: 'Todas las fotos' },
              { valor: 'seleccion', texto: 'Selección' },
            ]}
            valor={config.modo}
            onChange={(v) => setConfig({ modo: v })}
          />
        </div>
        {config.modo === 'seleccion' && (
          <div style={{ marginTop: 12 }}>
            <Deslizador
              texto="Fotos a usar"
              valor={Math.min(config.fotosObjetivo, Math.max(listas, 1))}
              min={Math.min(config.pliegos, Math.max(listas, 1))}
              max={Math.max(listas, config.pliegos + 1)}
              onChange={(v) => setConfig({ fotosObjetivo: v })}
            />
            <p className="ayuda">Quita ráfagas casi iguales y mantiene todos los momentos del día. Las rechazadas en Lightroom nunca entran.</p>
          </div>
        )}
        <div style={{ marginTop: 12 }}>
          <Deslizador texto="Máximo por pliego" valor={config.maxFotosPliego} min={2} max={10} onChange={(v) => setConfig({ maxFotosPliego: v })} />
        </div>
      </section>

      <section className="bloque">
        <span className="etiqueta">Estilo</span>
        <Segmentado<NombreEstilo>
          opciones={[
            { valor: 'clasico', texto: 'Clásico' },
            { valor: 'sangre', texto: 'A sangre' },
            { valor: 'aire', texto: 'Con aire' },
          ]}
          valor={config.estilo}
          onChange={(v) => setConfig({ estilo: v })}
        />
        <div style={{ marginTop: 12 }}>
          <Interruptor texto="Permitir doble página" activo={config.permitirDoble} onChange={(v) => setConfig({ permitirDoble: v })} />
        </div>
      </section>

      <section className="bloque">
        <span className="etiqueta">Capítulos</span>
        <Segmentado
          opciones={[
            { valor: 'ninguno', texto: 'Ninguno' },
            { valor: 'carpetas', texto: 'Carpetas' },
            { valor: 'momentos', texto: 'Momentos' },
          ]}
          valor={config.capitulos}
          onChange={(v) => setConfig({ capitulos: v, pliegosCapitulo: {} })}
        />
        {capitulos.length > 1 ? (
          <div style={{ marginTop: 12, display: 'grid', gap: 6 }}>
            {capitulos.map((c) => (
              <div key={c.id} className="fila" style={{ justifyContent: 'space-between' }}>
                <span style={{ fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.nombre}</span>
                <input
                  type="number"
                  min={0}
                  placeholder={String(porCap.get(c.id) ?? 'auto')}
                  value={config.pliegosCapitulo[c.id] ?? ''}
                  onChange={(e) =>
                    setConfig({
                      pliegosCapitulo: { ...config.pliegosCapitulo, [c.id]: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)) },
                    })
                  }
                  style={{ width: 64, height: 28, borderRadius: 7, border: '1px solid var(--linea-2)', padding: '0 8px', background: 'var(--blanco)' }}
                  aria-label={`Pliegos de ${c.nombre}`}
                />
              </div>
            ))}
            <p className="ayuda">Deja «auto» para repartir según el número de fotos.</p>
          </div>
        ) : (
          <p className="ayuda">
            {config.capitulos === 'carpetas' ? 'Usa subcarpetas (01 Preparativos, 02 Ceremonia…) para crear capítulos.' : config.capitulos === 'momentos' ? 'Se cortará en los saltos grandes de hora.' : 'Un único capítulo.'}
          </p>
        )}
      </section>

      <section className="bloque">
        <span className="etiqueta">Formato de prueba</span>
        <Segmentado
          opciones={FORMATOS.map((f) => ({ valor: f.id, texto: f.texto }))}
          valor={formatoActual}
          onChange={(id) => setConfig({ formato: FORMATOS.find((f) => f.id === id)!.f })}
        />
        <div className="rejilla-campos" style={{ marginTop: 10 }}>
          {(
            [
              ['anchoPagina', 'Ancho pág.'],
              ['alto', 'Alto'],
              ['sangrado', 'Sangrado'],
              ['zonaSegura', 'Z. segura'],
              ['zonaPliegue', 'Pliegue ±'],
            ] as [keyof Formato, string][]
          ).map(([k, t]) => (
            <label key={k} className="campo">
              {t}
              <input
                type="number"
                value={config.formato[k]}
                min={0}
                onChange={(e) => setConfig({ formato: { ...config.formato, [k]: Math.max(0, Number(e.target.value)) } })}
              />
            </label>
          ))}
        </div>
        <p className="ayuda">Medidas en mm solo para probar. Los perfiles reales de Kitoli y DreamBooksPro llegarán en la fase de producción.</p>
      </section>

      <section className="bloque">
        <span className="etiqueta">Orden</span>
        <Segmentado
          opciones={[
            { valor: 'fecha', texto: 'Hora de captura' },
            { valor: 'nombre', texto: 'Nombre' },
          ]}
          valor={config.orden}
          onChange={(v) => setConfig({ orden: v })}
        />
      </section>

      <section className="bloque">
        <button className="fila boton fantasma" style={{ width: '100%', justifyContent: 'space-between', padding: '0 4px' }} onClick={() => setVerPesos(!verPesos)}>
          <span className="etiqueta" style={{ margin: 0 }}>
            Pesos de la puntuación
          </span>
          <span style={{ transform: `rotate(${verPesos ? 90 : 0}deg)`, transition: 'transform .25s' }}>
            <Icono nombre="der" tam={14} />
          </span>
        </button>
        {verPesos && (
          <div style={{ marginTop: 10 }}>
            {[...CRITERIOS.map((c) => c.clave), 'ritmo' as const].map((k) => (
              <Deslizador
                key={k}
                texto={NOMBRE_PESO[k as keyof Pesos]}
                valor={config.pesos[k as keyof Pesos]}
                min={0}
                max={3}
                paso={0.1}
                formato={(v) => v.toFixed(1)}
                onChange={(v) => setPeso(k as keyof Pesos, v)}
              />
            ))}
          </div>
        )}
      </section>

      <div style={{ position: 'sticky', bottom: -40, zIndex: 5, paddingTop: 16, paddingBottom: 6, background: 'linear-gradient(transparent, var(--papel) 30%)' }}>
        <div className="fila">
          <button className="boton primario" style={{ flex: 1, justifyContent: 'center', height: 42 }} disabled={!listas || generando} onClick={() => generar()}>
            <Icono nombre="chispa" /> {resultado ? 'Aplicar cambios' : 'Generar álbum'} <kbd style={{ background: '#fff2', color: '#fffc', borderColor: '#fff3' }}>G</kbd>
          </button>
          <button className="boton icono" style={{ height: 42, width: 42 }} title="Regenerar (variación) · R" disabled={!listas || generando} onClick={() => generar({ regenerar: true })}>
            <Icono nombre="recargar" />
          </button>
        </div>
      </div>
    </aside>
  );
}
