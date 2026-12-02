export * from './tipos';
export { FORMATO_PRUEBA, PESOS_POR_DEFECTO, UMBRALES, estiloBase } from './config';
export { maquetarAlbum, recomponerPliego, ordenarFotos, pesosCompletos, calcularMetricas } from './motor';
export { componerPliego } from './componer';
export type { ContextoComposicion } from './componer';
export { importancia, hamming } from './similitud';
export { conSangrado, zonaPliegue, anchoPliego } from './geometria';
export { calcularEncuadre as calcularEncuadreFoto } from './encuadre';
export { componerPliego as alternativasPliego } from './componer';
