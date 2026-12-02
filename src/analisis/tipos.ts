import type { Caja, Cara, ColorLab } from '@/motor';

export interface MetadatosFoto {
  fecha: number | null;
  valoracion: number;
  etiqueta: string | null;
  camara: string | null;
}

export interface AnalisisFoto {
  ancho: number;
  alto: number;
  caras: Cara[];
  interes: Caja | null;
  color: ColorLab;
  bn: boolean;
  /** Varianza del laplaciano (se normaliza por percentil en el álbum). */
  nitidezBruta: number;
  hash: string;
  ms: number;
}

export interface ResultadoProceso {
  meta: MetadatosFoto;
  analisis: AnalisisFoto;
  miniatura: Blob;
  vista: Blob;
}
