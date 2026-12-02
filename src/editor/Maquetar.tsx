import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import type { ModoFotos, NombreEstilo } from '@/motor';
import { Deslizador, Icono, Interruptor, Segmentado } from '@/ui/controles';
import { useEditor, type OpcionesMaquetar } from './estado';

export function DialogoMaquetar({ abierto, cerrar }: { abierto: boolean; cerrar: () => void }) {
  const proyecto = useEditor((s) => s.proyecto)!;
  const maquetar = useEditor((s) => s.maquetar);
  const trabajando = useEditor((s) => s.trabajando);
  const n = proyecto.fotos.length;
  const bloqueados = proyecto.pliegos.filter((p) => p.bloqueado).length;
  const [op, setOp] = useState<OpcionesMaquetar>(() => ({
    pliegos: proyecto.pliegos.length || Math.max(8, Math.min(60, Math.round(n / 3.4))),
    estilo: proyecto.estilo,
    modo: 'todas',
    fotosObjetivo: Math.round(n * 0.75),
    capitulosPliegos: {},
    maxFotosPliego: 7,
    permitirDoble: true,
  }));
  const set = (c: Partial<OpcionesMaquetar>) => setOp((o) => ({ ...o, ...c }));
  const ir = async () => {
    await maquetar({ ...op, semilla: Math.floor(Math.random() * 1e6) });
    cerrar();
  };
  return (
    <AnimatePresence>
      {abierto && (
        <>
          <motion.div className="velo" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={cerrar} />
          <motion.div
            className="dialogo"
            initial={{ opacity: 0, y: 20, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            role="dialog"
            aria-label="Maquetar automáticamente"
          >
            <div className="fila" style={{ justifyContent: 'space-between' }}>
              <h2>Maquetar automáticamente</h2>
              <button className="boton icono fantasma" onClick={cerrar}>
                <Icono nombre="cerrar" />
              </button>
            </div>
            <p className="ayuda" style={{ marginBottom: 14 }}>
              {n} fotos. {bloqueados ? `Se conservan ${bloqueados} pliegos bloqueados; ` : ''}el resto se genera de nuevo.
            </p>
            <Deslizador texto="Número de pliegos" valor={op.pliegos} min={2} max={80} onChange={(v) => set({ pliegos: v })} />
            <p className="ayuda">{(n / Math.max(1, op.pliegos)).toFixed(1)} fotos por pliego de media</p>
            <div style={{ marginTop: 14 }}>
              <span className="etiqueta">Fotos</span>
              <Segmentado<ModoFotos>
                opciones={[
                  { valor: 'todas', texto: 'Usar todas' },
                  { valor: 'seleccion', texto: 'Seleccionar las mejores' },
                ]}
                valor={op.modo}
                onChange={(v) => set({ modo: v })}
              />
              {op.modo === 'seleccion' && (
                <div style={{ marginTop: 10 }}>
                  <Deslizador texto="Fotos a usar" valor={Math.min(op.fotosObjetivo, n)} min={Math.min(op.pliegos, n)} max={n} onChange={(v) => set({ fotosObjetivo: v })} />
                </div>
              )}
            </div>
            <div style={{ marginTop: 14 }}>
              <span className="etiqueta">Estilo</span>
              <Segmentado<NombreEstilo>
                opciones={[
                  { valor: 'clasico', texto: 'Margen fino' },
                  { valor: 'sangre', texto: 'A sangre' },
                  { valor: 'aire', texto: 'Con aire' },
                ]}
                valor={op.estilo}
                onChange={(v) => set({ estilo: v })}
              />
            </div>
            <div style={{ marginTop: 14 }}>
              <Deslizador texto="Máximo de fotos por pliego" valor={op.maxFotosPliego} min={2} max={10} onChange={(v) => set({ maxFotosPliego: v })} />
              <div style={{ marginTop: 10 }}>
                <Interruptor texto="Permitir fotos a doble página" activo={op.permitirDoble} onChange={(v) => set({ permitirDoble: v })} />
              </div>
            </div>
            {proyecto.capitulos.length > 1 && (
              <div style={{ marginTop: 14 }}>
                <span className="etiqueta">Pliegos por capítulo (vacío = automático)</span>
                <div style={{ display: 'grid', gap: 6 }}>
                  {proyecto.capitulos.map((c) => (
                    <div key={c.id} className="fila" style={{ justifyContent: 'space-between' }}>
                      <span>{c.nombre}</span>
                      <input
                        type="number"
                        min={0}
                        className="numero"
                        placeholder="auto"
                        value={op.capitulosPliegos[c.id] ?? ''}
                        onChange={(e) => set({ capitulosPliegos: { ...op.capitulosPliegos, [c.id]: e.target.value === '' ? undefined : Number(e.target.value) } })}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
            <button className="boton primario" style={{ marginTop: 20, width: '100%', justifyContent: 'center', height: 44 }} disabled={!n || !!trabajando} onClick={ir} data-prueba="maquetar-ir">
              <Icono nombre="chispa" /> {trabajando ?? 'Maquetar el álbum'}
            </button>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
