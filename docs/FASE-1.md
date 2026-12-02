# Fase 1 · Motor de maquetación y banco de pruebas

**Estado:** desplegada y probada en el navegador, en espera de tu valoración con fotos reales.
**Producción:** https://maquetador-mb.netlify.app
**Fecha:** 2 de diciembre de 2026

## Qué hay

### Motor (`src/motor/`, TypeScript puro, sin DOM)
- **Reparto en pliegos** por programación dinámica: exactamente N pliegos, global o por capítulo. Corta en los saltos de hora (cambios de momento) y equilibra la densidad.
- **Refinado de cortes**: mueve fotos entre pliegos vecinos si la puntuación conjunta mejora.
- **Composición de cada pliego** combinando:
  - biblioteca curada (a sangre, con margen, encajada, con aire, escalonadas, principal + detalle, rejillas, protagonista + apoyos, doble página, panorámica);
  - generación dinámica por árboles de cortes guillotina (2 a 5 fotos por página, 2–90 árboles por caso). Cada hueco toma la proporción exacta de su foto, así que el recorte es casi nulo;
  - armonización entre páginas: los bloques se igualan en altura y se centran en la misma línea.
- **Reencuadre automático** que aleja las caras de los bordes, del corte y del pliegue.
- **Puntuación** con 9 criterios, todos ajustables desde la pantalla: jerarquía, recorte, caras, alineación, cronología, color, equilibrio u ocupación, resolución y repetición. A eso se suma el ritmo entre pliegos, resuelto con Viterbi sobre 8 alternativas por pliego.
- **Dos modos**: «Todas las fotos» y «Selección». La selección quita ráfagas casi iguales (por huella perceptual), respeta las rechazadas de Lightroom y mantiene representados todos los momentos.
- **Bloqueo de pliegos**: el resto se regenera alrededor de los bloqueados. «R» da una variación nueva.
- **Estilos**: clásico, a sangre y con aire. Cada estilo solo usa las familias de plantillas coherentes con él.

### Análisis local (`src/analisis/`), en workers y sin subir nada
- EXIF/XMP: hora de captura con subsegundos, valoración y etiqueta de Lightroom, cámara.
- Orientación EXIF aplicada al decodificar.
- Miniatura de 560 px y vista de 1800 px.
- Color medio en Lab, detección de blanco y negro, nitidez (varianza del laplaciano, normalizada por percentil dentro del álbum), huella dHash y zona de interés.
- **Caras con YuNet** (OpenCV Zoo, licencia MIT, 230 KB) sobre ONNX Runtime Web.
- Caché en IndexedDB: reabrir una carpeta ya analizada es instantáneo.

### Pantalla de evaluación (`src/evaluacion/`)
- Elegir carpeta (File System Access API), reabrir la última o arrastrarla. Las subcarpetas se convierten en capítulos.
- Rejilla de pliegos con capas conmutables: pliegue, caras, zona segura y % de recorte.
- Detalle de cada pliego con:
  - desglose de puntuación y avisos;
  - 8 alternativas;
  - 👍/👎 y nota;
  - bloqueo.
  - Atajos: `←/→`, `1–8`, `L`, `Q/W`, `Esc`.
- Ajuste de pesos, formato de prueba editable y comparación A/B (fijas un resultado como A y lo comparas con el actual).
- **Exportar valoraciones** en JSON, sin imágenes, para que yo ajuste el motor con tu criterio.

## Pruebas
- `npm test`: 23 pruebas, entre ellas pruebas de propiedades con fast-check. Comprueban que cada foto se coloca exactamente una vez, que no hay solapes ni huecos fuera del pliego, que los encuadres son válidos, que solo la doble página y la panorámica cruzan el pliego, el determinismo, los bloqueos, la selección y los capítulos.
- `npm run informe-motor -- salida.html`: álbumes sintéticos dibujados en SVG, con métricas y tiempos.
- `node scripts/capturas.cjs <url> <carpeta> <salida>`: prueba de extremo a extremo con capturas.

### Rendimiento medido
| Caso | Tiempo |
|---|---|
| 150 fotos → 40 pliegos (clásico) | 1,2 s |
| 300 fotos → 40 pliegos (a sangre) | 1,4 s |
| 107 fotos reales de prueba en producción (análisis completo con caras + maquetación) | 11,3 s |

## Capturas (producción)
- `docs/capturas/fase-1/01-bienvenida.jpg`
- `docs/capturas/fase-1/03-album.jpg`: álbum clásico por capítulos
- `docs/capturas/fase-1/04-caras.jpg`: capa de caras
- `docs/capturas/fase-1/05-detalle.jpg`: detalle con desglose y alternativas
- `docs/capturas/fase-1/07-sangre.jpg`: estilo a sangre
- `docs/capturas/fase-1/informe-motor-sintetico.jpg`: banco sintético

Las fotos de prueba son recortes de imágenes libres de OpenCV y scikit-image. Una de ellas es una foto de grupo que ya trae dibujados los recuadros de cara de origen, así que esos recuadros verdes no los pinta la aplicación.

## Lo pendiente

**Para cerrar la fase 1 (necesito tu juicio)**
1. Probarla con 2 o 3 bodas reales en Chrome, valorar los pliegos y enviarme el JSON de «Valoraciones».
2. Ajustar pesos y plantillas con esas valoraciones hasta que te gusten los diseños.

**Mejoras del motor ya identificadas**
- Detección de caras pequeñas en fotos de grupo: analizar por mosaicos (hoy YuNet trabaja sobre la imagen reducida a 640 px).
- Variedad de plantillas: más familias editoriales, como foto pequeña centrada con mucho aire, tríptico o tira de detalles.
- Cálculo aproximado de la importancia cuando no hay valoraciones de Lightroom (sonrisas, ojos abiertos).
- Recomponer automáticamente al quitar o añadir una foto: el motor ya tiene `recomponerPliego`, pero la pantalla todavía no lo usa (llega con el editor).

**Infraestructura**
- Pasar el repositorio a privado. No es posible desde esta sesión: hazlo en GitHub › Settings › General › Danger Zone › Change visibility.
- Conectar el repositorio a Netlify para que `main` publique producción y cada rama tenga su vista previa: en Netlify, sitio `maquetador-mb` › Project configuration › Build & deploy › Link repository › GitHub › `marcosbabiano/maquetador`. Hoy el despliegue es manual desde esta sesión.
- Supabase: el plan está en `docs/ARQUITECTURA.md` §11 y no se ha aplicado nada. Se hará al empezar la fase 2.
