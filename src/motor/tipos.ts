/**
 * Tipos del motor de maquetación.
 *
 * Convenciones:
 * - Geometría del álbum en milímetros. Origen en la esquina superior izquierda
 *   del pliego ya cortado (sin sangrado). El pliego mide 2 × anchoPagina.
 * - Geometría de la foto normalizada 0..1 sobre la imagen ya orientada (EXIF aplicado).
 */

export interface Caja {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Cara extends Caja {
  confianza: number;
}

export interface ColorLab {
  l: number;
  a: number;
  b: number;
}

export interface FotoMotor {
  id: string;
  nombre: string;
  /** Píxeles del original ya orientado. */
  ancho: number;
  alto: number;
  /** Hora de captura en ms (null si no hay EXIF). */
  fecha: number | null;
  /** Valoración de Lightroom 0..5 (−1 = rechazada). */
  valoracion: number;
  /** Marcada a mano como protagonista. */
  favorita?: boolean;
  caras: Cara[];
  /** Zona de interés cuando no hay caras (saliencia). */
  interes?: Caja | null;
  color?: ColorLab | null;
  bn?: boolean;
  /** Nitidez relativa 0..1. */
  nitidez?: number;
  /** Huella perceptual de 64 bits en hexadecimal. */
  hash?: string;
  capituloId?: string;
}

export interface Formato {
  anchoPagina: number;
  alto: number;
  sangrado: number;
  zonaSegura: number;
  /** Media anchura de la zona del pliego (a cada lado del centro). */
  zonaPliegue: number;
}

export type NombreEstilo = 'clasico' | 'sangre' | 'aire';

export interface Estilo {
  nombre: NombreEstilo;
  /** Margen exterior en mm. */
  margen: number;
  /** Margen junto al pliego en mm (lado interior de cada página). */
  margenInterior: number;
  /** Separación entre fotos en mm. */
  separacion: number;
  minFotosPliego: number;
  maxFotosPliego: number;
  permitirDoble: boolean;
  permitirSangre: boolean;
  permitirPaginaVacia: boolean;
  /** Las páginas con fotos se llenan por completo (sin aire sobrante). */
  rellenar: boolean;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Rol = 'protagonista' | 'apoyo' | 'detalle';
export type Ajuste = 'llenar' | 'encajar';
type AnclaSimple = 'centro' | 'arriba' | 'abajo' | 'izquierda' | 'derecha' | 'interior' | 'exterior';
export type Ancla = AnclaSimple | `${'arriba' | 'abajo'}-${'interior' | 'exterior'}`;

/** Hueco de un esquema, antes de colocar fotos. */
export interface HuecoEsquema {
  rect: Rect;
  ajuste: Ajuste;
  ancla?: Ancla;
  /** Toca algún borde de corte: se extiende al sangrado. */
  sangre: boolean;
  /** Proporción exacta prevista por el generador dinámico (para ajuste perfecto). */
  proporcionPrevista?: number;
}

export interface Esquema {
  id: string;
  familia: string;
  huecos: HuecoEsquema[];
  /** Página vacía intencionada. */
  conPaginaVacia?: boolean;
}

export interface Encuadre {
  /** Ventana visible dentro de la foto, normalizada. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface HuecoMaquetado {
  id: string;
  /** Rectángulo final (mm, coordenadas del pliego cortado, sin sangrado). */
  rect: Rect;
  /** Rectángulo con sangrado añadido en los bordes que tocan el corte. */
  rectSangre: Rect;
  fotoId: string;
  encuadre: Encuadre;
  rol: Rol;
  sangre: boolean;
}

export type Criterio =
  | 'jerarquia'
  | 'recorte'
  | 'caras'
  | 'cronologia'
  | 'color'
  | 'equilibrio'
  | 'resolucion'
  | 'similares'
  | 'alineacion';

export type Desglose = Record<Criterio, number>;

export interface Pesos extends Record<Criterio, number> {
  ritmo: number;
}

export interface Aviso {
  tipo: 'cara-cortada' | 'cara-pliegue' | 'cara-borde' | 'baja-resolucion' | 'recorte-fuerte' | 'similares';
  fotoId?: string;
  detalle: string;
}

export interface DisenoPliego {
  esquemaId: string;
  familia: string;
  huecos: HuecoMaquetado[];
  desglose: Desglose;
  total: number;
  avisos: Aviso[];
  /** Página donde está el hueco mayor (0 izquierda, 1 derecha, 0.5 cruza el pliegue). */
  ladoProtagonista: number;
  densidad: number;
}

export interface PliegoMaquetado {
  id: string;
  capituloId: string;
  fotos: string[];
  diseno: DisenoPliego;
  alternativas: DisenoPliego[];
  bloqueado: boolean;
}

export interface Capitulo {
  id: string;
  nombre: string;
  /** Pliegos fijados para este capítulo (si no, reparto proporcional). */
  pliegos?: number;
}

export type ModoFotos = 'todas' | 'seleccion';

export interface EntradaAlbum {
  fotos: FotoMotor[];
  formato: Formato;
  estilo: Estilo;
  pesos?: Partial<Pesos>;
  /** Número total de pliegos. */
  pliegos: number;
  capitulos?: Capitulo[];
  modo?: ModoFotos;
  /** En modo selección, número de fotos objetivo. */
  fotosObjetivo?: number;
  orden?: 'fecha' | 'nombre';
  /** Pliegos bloqueados por posición (índice global). */
  bloqueados?: { indice: number; pliego: PliegoMaquetado }[];
  semilla?: number;
  alternativasPorPliego?: number;
}

export interface ResultadoAlbum {
  pliegos: PliegoMaquetado[];
  /** Fotos que el modo selección dejó fuera. */
  descartadas: string[];
  avisos: string[];
  metricas: MetricasAlbum;
}

export interface MetricasAlbum {
  puntuacionMedia: number;
  recorteMedio: number;
  carasEnRiesgo: number;
  repeticionesFamilia: number;
  milisegundos: number;
  fotosColocadas: number;
}
