import type { Estilo, Formato, NombreEstilo, Pesos } from './tipos';

/**
 * Formato de prueba por defecto. No corresponde a ningún laboratorio: las medidas
 * reales llegan con los perfiles de laboratorio editables.
 */
export const FORMATO_PRUEBA: Formato = {
  anchoPagina: 300,
  alto: 300,
  sangrado: 3,
  zonaSegura: 8,
  zonaPliegue: 12,
};

export function estiloBase(nombre: NombreEstilo, formato: Formato): Estilo {
  // Los márgenes escalan con el lado corto de la página (referencia 300 mm).
  const k = Math.min(formato.anchoPagina, formato.alto) / 300;
  const comun = {
    minFotosPliego: 1,
    maxFotosPliego: 8,
    permitirDoble: true,
  };
  switch (nombre) {
    case 'sangre':
      return { ...comun, nombre, margen: 0, margenInterior: 1.25 * k, separacion: 2.5 * k, permitirSangre: true, rellenar: true, permitirPaginaVacia: false };
    case 'aire':
      return { ...comun, nombre, margen: 28 * k, margenInterior: 22 * k, separacion: 7 * k, permitirSangre: true, rellenar: false, permitirPaginaVacia: true };
    case 'clasico':
    default:
      return { ...comun, nombre: 'clasico', margen: 12 * k, margenInterior: 12 * k, separacion: 3.5 * k, permitirSangre: true, rellenar: true, permitirPaginaVacia: false };
  }
}

export const PESOS_POR_DEFECTO: Pesos = {
  jerarquia: 1.0,
  recorte: 1.2,
  caras: 1.6,
  cronologia: 0.7,
  color: 0.4,
  equilibrio: 0.5,
  resolucion: 1.0,
  similares: 0.5,
  alineacion: 1.1,
  ritmo: 0.8,
};

export const UMBRALES = {
  /** Recorte por encima del cual un diseño se descarta. */
  recorteMaximo: 0.42,
  /** Ppp efectivos mínimos aceptables y deseables. */
  pppMinimo: 150,
  pppDeseable: 240,
  /** Distancia de Hamming para considerar dos fotos casi iguales. */
  hammingSimilar: 10,
  /** Relación de áreas para considerar que hay una protagonista clara. */
  relacionJerarquia: 1.6,
};
