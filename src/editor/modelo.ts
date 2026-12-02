/**
 * Modelo del proyecto (documento del álbum). Geometría en milímetros sobre el
 * pliego cortado; los rectángulos de las fotos pueden salir al sangrado.
 */
import {
  calcularEncuadreFoto,
  type Caja,
  type Cara,
  type ColorLab,
  type DisenoPliego,
  type Formato,
  type FotoMotor,
  type NombreEstilo,
} from '@/motor';

export type EstadoProyecto = 'pendiente' | 'en_edicion' | 'en_revision' | 'aprobado' | 'finalizado';

export const ESTADOS: { valor: EstadoProyecto; texto: string; color: string }[] = [
  { valor: 'pendiente', texto: 'Pendiente', color: '#a89a8b' },
  { valor: 'en_edicion', texto: 'En edición', color: '#b89576' },
  { valor: 'en_revision', texto: 'En revisión', color: '#6f8fb0' },
  { valor: 'aprobado', texto: 'Aprobado', color: '#7d8a5f' },
  { valor: 'finalizado', texto: 'Finalizado', color: '#2a241f' },
];

export interface FotoDoc {
  id: string;
  nombre: string;
  ruta: string;
  huella: string;
  carpeta: string | null;
  ancho: number;
  alto: number;
  fecha: number | null;
  valoracion: number;
  caras: Cara[];
  interes: Caja | null;
  color: ColorLab | null;
  bn: boolean;
  nitidezBruta: number;
  hash: string;
  favorita?: boolean;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ElemFoto extends Rect {
  id: string;
  tipo: 'foto';
  giro: number;
  fotoId: string | null;
  /** Ventana visible de la foto (normalizada). */
  encuadre: Caja;
  borde: number;
  colorBorde: string;
}

export interface ElemTexto extends Rect {
  id: string;
  tipo: 'texto';
  giro: number;
  texto: string;
  fuente: 'serif' | 'sans';
  tamano: number;
  color: string;
  alinear: 'left' | 'center' | 'right';
  cursiva: boolean;
}

export type Elemento = ElemFoto | ElemTexto;

export interface PliegoDoc {
  id: string;
  capituloId: string;
  bloqueado: boolean;
  fondo: string;
  elementos: Elemento[];
  familia?: string;
}

export interface Capitulo {
  id: string;
  nombre: string;
  pliegos?: number;
}

export interface Proyecto {
  id: string;
  titulo: string;
  cliente: string;
  clienteEmail: string;
  estado: EstadoProyecto;
  creado: number;
  actualizado: number;
  /** Revisión confirmada por el servidor (0 = nunca sincronizado). */
  revisionServidor: number;
  formato: Formato;
  /** Ancho del lomo en mm (portada). */
  lomo: number;
  estilo: NombreEstilo;
  carpeta: string | null;
  fotos: FotoDoc[];
  capitulos: Capitulo[];
  pliegos: PliegoDoc[];
  portada: PliegoDoc | null;
  revision?: { token?: string; ultimaVersion?: number };
}

export function nuevoId(): string {
  return crypto.randomUUID();
}

export const idCorto = () => Math.random().toString(36).slice(2, 10);

export function proyectoVacio(titulo: string, formato: Formato): Proyecto {
  const ahora = Date.now();
  return {
    id: nuevoId(),
    titulo,
    cliente: '',
    clienteEmail: '',
    estado: 'pendiente',
    creado: ahora,
    actualizado: ahora,
    revisionServidor: 0,
    formato,
    lomo: 12,
    estilo: 'clasico',
    carpeta: null,
    fotos: [],
    capitulos: [{ id: 'general', nombre: 'General' }],
    pliegos: [],
    portada: null,
  };
}

export function fotoAMotor(f: FotoDoc, nitidez = 0.6, capituloId?: string): FotoMotor {
  return {
    id: f.id,
    nombre: f.nombre,
    ancho: f.ancho,
    alto: f.alto,
    fecha: f.fecha,
    valoracion: f.valoracion,
    favorita: f.favorita,
    caras: f.caras,
    interes: f.interes,
    color: f.color,
    bn: f.bn,
    nitidez,
    hash: f.hash,
    capituloId,
  };
}

/** Convierte un diseño del motor en elementos editables. */
export function elementosDesdeDiseno(d: DisenoPliego): ElemFoto[] {
  return d.huecos.map((h) => ({
    id: idCorto(),
    tipo: 'foto',
    ...h.rectSangre,
    giro: 0,
    fotoId: h.fotoId,
    encuadre: { ...h.encuadre },
    borde: 0,
    colorBorde: '#ffffff',
  }));
}

export function fotosDePliego(p: PliegoDoc): string[] {
  return p.elementos.filter((e): e is ElemFoto => e.tipo === 'foto' && !!e.fotoId).map((e) => e.fotoId!);
}

/** Encuadre para una foto en un hueco de cierta proporción (respeta caras). */
export function encuadrePara(f: FotoDoc, proporcionHueco: number): Caja {
  return calcularEncuadreFoto(fotoAMotor(f), proporcionHueco);
}

/** Reajusta el encuadre al cambiar la proporción del hueco conservando centro y zoom. */
export function reajustarEncuadre(e: Caja, foto: { ancho: number; alto: number }, proporcionHueco: number): Caja {
  const pf = foto.ancho / foto.alto;
  const cx = e.x + e.w / 2;
  const cy = e.y + e.h / 2;
  // Zoom actual: la ventana completa tiene una dimensión igual a 1
  const zoom = Math.max(e.w, e.h);
  let w: number;
  let h: number;
  if (proporcionHueco > pf) {
    w = 1;
    h = pf / proporcionHueco;
  } else {
    h = 1;
    w = proporcionHueco / pf;
  }
  const z = Math.min(1, Math.max(0.05, zoom || 1));
  w *= z;
  h *= z;
  return limitarEncuadre({ x: cx - w / 2, y: cy - h / 2, w, h });
}

export function limitarEncuadre(e: Caja): Caja {
  const w = Math.min(1, e.w);
  const h = Math.min(1, e.h);
  return { x: Math.min(1 - w, Math.max(0, e.x)), y: Math.min(1 - h, Math.max(0, e.y)), w, h };
}

/** Acerca o aleja el encuadre alrededor de un punto (factor < 1 acerca). */
export function zoomEncuadre(e: Caja, factor: number, px = 0.5, py = 0.5): Caja {
  const max = Math.max(e.w, e.h);
  let f = factor;
  if (max * f > 1) f = 1 / max;
  if (Math.min(e.w, e.h) * f < 0.04) f = 0.04 / Math.min(e.w, e.h);
  const w = e.w * f;
  const h = e.h * f;
  const ax = e.x + e.w * px;
  const ay = e.y + e.h * py;
  return limitarEncuadre({ x: ax - w * px, y: ay - h * py, w, h });
}

export function resumen(p: Proyecto) {
  const usadas = new Set(p.pliegos.flatMap(fotosDePliego));
  return { pliegos: p.pliegos.length, fotos: p.fotos.length, usadas: usadas.size };
}
