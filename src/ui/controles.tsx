import { motion } from 'motion/react';
import { useId, type ReactNode } from 'react';

export function Segmentado<T extends string | number>({
  opciones,
  valor,
  onChange,
}: {
  opciones: { valor: T; texto: ReactNode }[];
  valor: T;
  onChange: (v: T) => void;
}) {
  const id = useId();
  return (
    <div className="segmentado" role="group">
      {opciones.map((o) => (
        <button key={String(o.valor)} type="button" aria-pressed={o.valor === valor} onClick={() => onChange(o.valor)}>
          {o.valor === valor && (
            <motion.span layoutId={`pastilla-${id}`} className="pastilla" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />
          )}
          {o.texto}
        </button>
      ))}
    </div>
  );
}

export function Interruptor({ texto, activo, onChange }: { texto: ReactNode; activo: boolean; onChange: (v: boolean) => void }) {
  return (
    <div
      className="interruptor"
      role="switch"
      aria-checked={activo}
      tabIndex={0}
      onClick={() => onChange(!activo)}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          onChange(!activo);
        }
      }}
    >
      <span>{texto}</span>
      <span className="pista" />
    </div>
  );
}

export function Deslizador({
  texto,
  valor,
  min,
  max,
  paso = 1,
  formato = (v: number) => String(v),
  onChange,
}: {
  texto: ReactNode;
  valor: number;
  min: number;
  max: number;
  paso?: number;
  formato?: (v: number) => string;
  onChange: (v: number) => void;
}) {
  const p = ((valor - min) / (max - min)) * 100;
  return (
    <label className="deslizador">
      <span>{texto}</span>
      <output>{formato(valor)}</output>
      <input
        type="range"
        min={min}
        max={max}
        step={paso}
        value={valor}
        style={{ ['--p' as string]: `${p}%` }}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

const trazos: Record<string, ReactNode> = {
  carpeta: <path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h4l2 2h9A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" />,
  chispa: <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" />,
  candado: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  abierto: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 7.5-2" />
    </>
  ),
  arriba: <path d="M7 11v9H4v-9zM7 11l4-8c1.5 0 2.5 1 2.5 2.5V9h5a2 2 0 0 1 2 2.3l-1.2 6.6A2.5 2.5 0 0 1 16.8 20H7" />,
  abajo: <path d="M17 13V4h3v9zM17 13l-4 8c-1.5 0-2.5-1-2.5-2.5V15h-5a2 2 0 0 1-2-2.3l1.2-6.6A2.5 2.5 0 0 1 7.2 4H17" />,
  capas: <path d="m12 3 9 5-9 5-9-5zM3 13l9 5 9-5M3 17.5l9 5 9-5" />,
  cerrar: <path d="M6 6l12 12M18 6 6 18" />,
  izq: <path d="M15 5l-7 7 7 7" />,
  der: <path d="M9 5l7 7-7 7" />,
  descargar: <path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 20h14" />,
  rejilla: <path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />,
  ojo: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  estrella: <path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z" />,
  recargar: <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />,
  ab: <path d="M4 18 8 6l4 12M5.3 14h5.4M15 6h3a3 3 0 0 1 0 6h-3zm0 6h3.5a3 3 0 0 1 0 6H15z" />,
};

export function Icono({ nombre, tam = 16, relleno = false }: { nombre: keyof typeof trazos | string; tam?: number; relleno?: boolean }) {
  return (
    <svg
      width={tam}
      height={tam}
      viewBox="0 0 24 24"
      fill={relleno ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {trazos[nombre]}
    </svg>
  );
}
