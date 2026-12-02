import type { Criterio, Pesos } from '@/motor';

const FAMILIAS: Record<string, string> = {
  sangre: 'a sangre',
  margen: 'con margen',
  encajada: 'encajada',
  aire: 'con aire',
  escalonadas: 'escalonadas',
  'principal-detalle': 'principal y detalle',
  rejilla: 'rejilla',
  'protagonista-apoyos': 'protagonista y apoyos',
  mosaico: 'mosaico',
  'mosaico-aire': 'mosaico con aire',
  vacia: 'en blanco',
  doble: 'doble página',
  panoramica: 'panorámica',
};

export function nombreFamilia(f: string): string {
  if (FAMILIAS[f]) return capital(FAMILIAS[f]);
  const [a, b] = f.split('+');
  if (a && b) return `${capital(FAMILIAS[a] ?? a)} · ${FAMILIAS[b] ?? b}`;
  return f;
}

function capital(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export const CRITERIOS: { clave: Criterio; nombre: string; ayuda: string }[] = [
  { clave: 'jerarquia', nombre: 'Jerarquía', ayuda: 'Una foto protagonista clara y que sea la mejor' },
  { clave: 'recorte', nombre: 'Recorte', ayuda: 'Cuánta imagen se pierde al encajar' },
  { clave: 'caras', nombre: 'Caras', ayuda: 'Lejos de cortes, bordes y del pliegue' },
  { clave: 'alineacion', nombre: 'Alineación', ayuda: 'Bordes que comparten líneas, sin casi-alineaciones' },
  { clave: 'cronologia', nombre: 'Cronología', ayuda: 'Orden de lectura según la hora de captura' },
  { clave: 'color', nombre: 'Color', ayuda: 'Coherencia de tono; no mezclar B/N y color' },
  { clave: 'equilibrio', nombre: 'Equilibrio', ayuda: 'Peso entre páginas y ocupación del papel' },
  { clave: 'resolucion', nombre: 'Resolución', ayuda: 'Ppp efectivos al tamaño impreso' },
  { clave: 'similares', nombre: 'Repetición', ayuda: 'Evitar fotos casi iguales juntas' },
];

export const NOMBRE_PESO: Record<keyof Pesos, string> = {
  ...Object.fromEntries(CRITERIOS.map((c) => [c.clave, c.nombre])),
  ritmo: 'Ritmo entre pliegos',
} as Record<keyof Pesos, string>;

export function claseNota(v: number): 'alta' | 'media' | 'baja' {
  return v >= 0.9 ? 'alta' : v >= 0.78 ? 'media' : 'baja';
}
