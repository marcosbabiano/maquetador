/** Tira de pliegos (abajo) y vista general: navegación y reordenación arrastrando. */
import { motion } from 'motion/react';
import { useState } from 'react';
import { Icono } from '@/ui/controles';
import { useEditor } from './estado';
import { MiniPliego } from './MiniPliego';

function usePliegosArrastrables() {
  const mover = useEditor((s) => s.moverPliego);
  const anadirFoto = useEditor((s) => s.anadirFotoAlPliego);
  const [origen, setOrigen] = useState<number | null>(null);
  const [destino, setDestino] = useState<number | null>(null);
  const props = (i: number) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      setOrigen(i);
      e.dataTransfer.setData('application/x-pliego', String(i));
      e.dataTransfer.effectAllowed = 'move';
    },
    onDragOver: (e: React.DragEvent) => {
      if (e.dataTransfer.types.includes('application/x-pliego') || e.dataTransfer.types.includes('application/x-foto')) {
        e.preventDefault();
        setDestino(i);
      }
    },
    onDragLeave: () => setDestino((d) => (d === i ? null : d)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      const foto = e.dataTransfer.getData('application/x-foto');
      if (foto && !e.dataTransfer.getData('application/x-pliego')) void anadirFoto(i, foto);
      else if (origen != null) mover(origen, i);
      setOrigen(null);
      setDestino(null);
    },
    onDragEnd: () => {
      setOrigen(null);
      setDestino(null);
    },
  });
  return { props, origen, destino };
}

export function Tira() {
  const proyecto = useEditor((s) => s.proyecto)!;
  const medios = useEditor((s) => s.medios);
  const actual = useEditor((s) => s.actual);
  const irA = useEditor((s) => s.irA);
  const anadir = useEditor((s) => s.anadirPliego);
  const { props, origen, destino } = usePliegosArrastrables();
  return (
    <div className="tira" data-prueba="tira">
      {proyecto.pliegos.map((p, i) => (
        <div
          key={p.id}
          className={`tira-item ${i === actual ? 'actual' : ''} ${destino === i && origen !== i ? 'destino' : ''} ${origen === i ? 'origen' : ''}`}
          onClick={() => irA(i)}
          {...props(i)}
        >
          <MiniPliego pliego={p} formato={proyecto.formato} medios={medios} />
          <span className="tira-n">
            {i + 1}
            {p.bloqueado ? ' · 🔒' : ''}
          </span>
        </div>
      ))}
      <button className="tira-mas" onClick={() => anadir(proyecto.pliegos.length - 1)} title="Añadir pliego">
        +
      </button>
    </div>
  );
}

export function VistaGeneral() {
  const proyecto = useEditor((s) => s.proyecto)!;
  const medios = useEditor((s) => s.medios);
  const actual = useEditor((s) => s.actual);
  const irA = useEditor((s) => s.irA);
  const bloquear = useEditor((s) => s.alternarBloqueo);
  const { props, origen, destino } = usePliegosArrastrables();
  const nombreCap = new Map(proyecto.capitulos.map((c) => [c.id, c.nombre]));
  return (
    <div className="general">
      {proyecto.pliegos.map((p, i) => (
        <div key={p.id} style={{ display: 'contents' }}>
          {proyecto.capitulos.length > 1 && (i === 0 || proyecto.pliegos[i - 1]!.capituloId !== p.capituloId) && (
            <div className="capitulo-titulo">
              <h3>{nombreCap.get(p.capituloId) ?? ''}</h3>
            </div>
          )}
          <motion.div
            layout
            transition={{ type: 'spring', stiffness: 420, damping: 36 }}
            className={`general-item ${i === actual ? 'actual' : ''} ${destino === i && origen !== i ? 'destino' : ''}`}
            onClick={() => irA(i)}
            {...(props(i) as object)}
            data-prueba="general-item"
          >
            <MiniPliego pliego={p} formato={proyecto.formato} medios={medios} />
            <div className="general-pie">
              <span className="num">{i + 1}</span>
              <button
                className={`mini ${p.bloqueado ? 'activo' : ''}`}
                onClick={(e) => {
                  e.stopPropagation();
                  bloquear(i);
                }}
                title={p.bloqueado ? 'Desbloquear' : 'Bloquear'}
              >
                <Icono nombre={p.bloqueado ? 'candado' : 'abierto'} tam={14} />
              </button>
            </div>
          </motion.div>
        </div>
      ))}
    </div>
  );
}
