# Maquetador · Marcos Babiano Fotografía
## Arquitectura, modelo de datos y plan por fases

> Estado: **propuesta pendiente de visto bueno**. No se ha tocado Supabase ni Netlify, y no hay código todavía.
> Fecha: 2 de diciembre de 2026.

---

## 1. Principios

1. **Las fotos nunca salen del Mac.** Los originales se leen con File System Access API (Chrome/Edge de escritorio). A la nube solo van datos del proyecto (JSON), metadatos de análisis (EXIF, cajas de caras normalizadas, color) y las vistas de revisión comprimidas.
2. **El motor de maquetación es una librería pura**: TypeScript sin DOM, determinista (semilla fija), ejecutable en un *web worker* y en Node para las pruebas. La interfaz solo lo llama.
3. **Local primero.** Todo cambio se guarda al instante en el navegador (IndexedDB) y se sincroniza con Supabase en segundo plano. El editor no espera nunca a la red.
4. **Puente aislado en Supabase.** Esquema `albumes`, bucket `albumes-revision`, funciones `albumes-*`. Todo con prefijo, todo reversible con un solo script. Nada existente se modifica.
5. **Unidades físicas.** Toda la geometría del álbum se guarda en milímetros sobre el formato del laboratorio; los píxeles solo existen al pintar o exportar.
6. **Fluidez medible.** Presupuesto: 60 fps al arrastrar, importación de 500 fotos sin bloquear la interfaz, maquetación completa de un álbum de 40 pliegos en menos de 3 s.

---

## 2. Arquitectura general

```
┌──────────────────────────── Chrome en el Mac ─────────────────────────────┐
│                                                                            │
│  Carpeta de originales ──(File System Access API, solo lectura)──┐         │
│                                                                   ▼         │
│  ┌──────────────┐   ┌───────────────────────────────────────────────────┐  │
│  │ Interfaz     │   │ Pool de workers (núcleos − 1)                      │  │
│  │ React + TS   │◄─►│  · import: EXIF, miniatura 320 px, vista 2048 px  │  │
│  │ Zustand      │   │  · análisis: caras, saliencia, color, nitidez,    │  │
│  │ + Immer      │   │    huella perceptual (pHash)                      │  │
│  └──────┬───────┘   │  · motor de maquetación                           │  │
│         │           │  · exportación 300 ppp (OffscreenCanvas + mozjpeg)│  │
│         │           └───────────────────────────────────────────────────┘  │
│         ▼                                                                  │
│  IndexedDB (proyecto, historial) · OPFS (miniaturas y vistas en caché)     │
└─────────┬──────────────────────────────────────────────────────────────────┘
          │ HTTPS (clave pública + sesión del estudio; RLS)
          ▼
┌─────────────────── Supabase (proyecto existente) ──────────────────────────┐
│  esquema albumes (RLS en todas las tablas)                                  │
│  bucket privado albumes-revision (vistas WebP de los pliegos)               │
│  Edge Functions albumes-revision / albumes-notificar  ← service_role vive   │
│                                                         solo aquí           │
└─────────▲──────────────────────────────────────────────────────────────────┘
          │ token del enlace (nunca acceso directo a tablas)
┌─────────┴──────────┐
│ Cliente en el móvil│  /r/<token>  · paso de páginas · comentarios · aprobar
└────────────────────┘
          Netlify: main → producción · cada rama → deploy preview
```

### 2.1 Stack

| Capa | Elección | Por qué |
|---|---|---|
| Base | React + TypeScript estricto + Vite | Lo pedido. |
| Estado del editor | Zustand + Immer (parches) | Los parches inversos de Immer dan deshacer/rehacer exacto y barato. |
| Datos remotos | supabase-js + TanStack Query | Caché e invalidación. |
| Persistencia local | Dexie (IndexedDB) + OPFS | Proyecto y caché de imágenes. |
| Arrastrar | dnd-kit | Accesible, sin re-render global. |
| Animación | Motion (Framer Motion) con FLIP manual en vistas con muchos elementos | Transiciones ricas sin penalizar el lienzo. |
| Listas grandes | TanStack Virtual | Panel con cientos de fotos. |
| EXIF / XMP | exifr | Lee solo la cabecera: fecha, orientación, cámara, **valoración y etiqueta de color de Lightroom**. |
| Caras | MediaPipe Face Detector (WASM/GPU), con YuNet/SCRFD en ONNX Runtime Web como alternativa | Se elige en la fase 1 midiendo con tus fotos (caras pequeñas en grupos, perfiles, velos). |
| JPEG final | mozjpeg en WASM (@jsquash/jpeg) | Control de calidad, submuestreo 4:4:4, inserción de ICC y 300 ppp en la cabecera. |
| PSD (fase 5) | ag-psd | PSD por capas en el navegador. |
| Pruebas | Vitest + fast-check (propiedades) + Playwright (capturas E2E) | |
| CI | GitHub Actions: tipos, lint, pruebas, build, informe de métricas del motor | |

### 2.2 Estructura del repositorio

```
src/
  motor/          librería pura de maquetación (sin DOM)
    geometria/    mm, sangrado, pliegue, zonas
    plantillas/   biblioteca + DSL + generador dinámico
    puntuacion/   criterios y pesos
    paginacion/   reparto en pliegos (programación dinámica)
    secuencia/    ritmo global (Viterbi sobre alternativas)
  analisis/       workers: import, EXIF, miniaturas, caras, color, pHash
  editor/         lienzo, paneles, atajos, comandos
  evaluacion/     pantalla para juzgar el motor (fase 1)
  produccion/     perfiles de laboratorio, avisos, exportación
  revision/       proofing del cliente (chunk aparte, ligero, móvil)
  datos/          supabase, sincronización, IndexedDB
  ui/             sistema de diseño (tokens, componentes)
supabase/
  migrations/     solo esquema albumes; incluye script de retirada total
  functions/      albumes-revision, albumes-notificar
tests/e2e/        Playwright con capturas
docs/
```

---

## 3. Motor de maquetación (el corazón)

### 3.1 Entradas

- **Fotos analizadas**: proporción, orientación EXIF aplicada, resolución original, hora de captura, valoración/etiqueta de Lightroom, cajas de caras, mapa de saliencia (zona de interés cuando no hay caras), color medio en Lab, blanco y negro sí/no, nitidez, pHash.
- **Formato**: medidas del pliego, sangrado, zona segura, zona de pliegue (del perfil del laboratorio).
- **Estructura**: capítulos con sus fotos y nº de pliegos (global o por capítulo).
- **Estilo del proyecto**: separación entre fotos (a sangre / fina / con aire), márgenes, máx. fotos por pliego, permitir doble página, densidad.
- **Restricciones**: pliegos bloqueados, fotos fijadas, fotos marcadas como protagonistas.

### 3.2 Plantillas: biblioteca + generación dinámica

- **DSL de plantillas** como árboles de cortes guillotina con proporciones relativas (no coordenadas absolutas), para que una misma plantilla se adapte a 30×30, 30×20, 40×30… Cada hueco lleva un rol (protagonista, apoyo, detalle) y reglas (puede cruzar el pliegue o no, a sangre o no).
- **Biblioteca curada**: familias *protagonista + apoyos*, *díptico*, *tríptico*, *galería*, *foto a sangre en una página + blanco*, *doble página*, *detalle con aire*, *mosaico*. Objetivo: ~70 bases × espejo × 3 estilos de margen → **más de 400 variantes**, ampliable por ti (guardar un pliego como plantilla).
- **Generación dinámica**: para un conjunto concreto de fotos se enumeran árboles de cortes y se resuelven las medidas para que **cada hueco tenga exactamente la proporción de su foto** (técnica tipo *Blocked Recursive Image Composition*). Resultado: recorte casi nulo con separaciones constantes. Se respeta el pliegue: ninguna frontera ni cara cae en la zona central salvo en la doble página intencionada.

### 3.3 Proceso

1. **Orden**: por hora de captura (corrigiendo desfases entre cámaras si se indica) o por nombre; capítulos como bloques contiguos.
2. **Reparto en pliegos** (programación dinámica): divide la secuencia de cada capítulo en exactamente *N* pliegos, minimizando el coste estimado de cada tramo y penalizando densidades monótonas. Respeta los bloqueos dividiendo el problema entre ellos.
3. **Composición de cada pliego**: candidatos (biblioteca + dinámicas) → asignación foto-hueco (orientación, protagonista, lectura cronológica) → **reencuadre automático** que coloca caras y zona de interés lejos de bordes y pliegue → puntuación.
4. **Alternativas**: se guardan las *K* mejores por pliego (6–10), forzando diversidad de familia.
5. **Secuencia global**: algoritmo de Viterbi sobre las alternativas para maximizar la suma de calidad de cada pliego más el ritmo entre pliegos vecinos (no repetir familia, alternar lado del protagonista, intercalar respiros a sangre tras pliegos densos).
6. **Recomposición local**: al añadir, quitar o fijar una foto, se recompone solo ese pliego (< 100 ms) intentando mantener su familia para no desorientar.

### 3.4 Puntuación

Cada criterio da un valor entre 0 y 1, con pesos editables desde la pantalla de evaluación:

| Criterio | Cómo se mide |
|---|---|
| **Jerarquía** | Una foto claramente mayor (área ≥ 1,6× la siguiente) y que sea la mejor candidata (valoración LR, caras grandes, nitidez, sin ráfaga similar). Las galerías intencionadas se evalúan aparte. |
| **Recorte** | Área perdida ponderada por el tamaño del hueco; por encima de un umbral (p. ej. 35 %) se descarta. |
| **Caras** | Distancia en mm de cada cara a los bordes del hueco, al corte y a la zona de pliegue. Cara cortada o en el pliegue = descartado. |
| **Ritmo** | Penalización por repetir familia, densidad o lado del protagonista en pliegos consecutivos. |
| **Color** | Distancia Lab entre fotos del pliego; mezclar B/N y color penaliza salvo que todo el pliego sea B/N. |
| **Cronología** | Inversiones en el orden de lectura (izquierda→derecha, arriba→abajo) respecto a la hora de captura. |
| **Resolución** (restricción) | Ppp efectivos a tamaño de impresión ≥ umbral del perfil. |
| **Similares** | No poner dos casi idénticas (pHash) en el mismo pliego. |

### 3.5 Pruebas del motor

- Unitarias: geometría, ajuste exacto de proporciones, pliegue, bloqueos, nº exacto de pliegos, determinismo.
- Propiedades (fast-check): para cualquier conjunto de fotos, ninguna cara cortada, ningún hueco fuera de la zona segura, todas las fotos colocadas una sola vez.
- Banco de referencia: juegos sintéticos y fotos libres de derechos; la CI publica un informe (recorte medio, caras en riesgo, repeticiones de familia, tiempo) para detectar regresiones.

---

## 4. Modelo de datos

### 4.1 Documento del álbum (JSON versionado)

El álbum se guarda como **un documento JSON** por proyecto (unos cientos de KB), no como miles de filas: casa con el autoguardado, el deshacer y las versiones inmutables para el cliente.

```ts
type Mm = number;

interface DocumentoAlbum {
  esquema: 1;
  formato: { productoId: string; anchoPliego: Mm; alto: Mm; sangrado: Mm; zonaSegura: Mm; zonaPliegue: Mm };
  estilo: { separacion: Mm; margen: Mm; fondo: Color; maxFotosPorPliego: number; dobleProhibida: boolean };
  capitulos: { id: string; nombre: string; pliegosObjetivo?: number }[];
  portada?: Portada;                      // tapa + lomo + contratapa
  pliegos: Pliego[];
}

interface Pliego {
  id: string;                             // estable: lo usan comentarios y aprobaciones
  capituloId: string;
  bloqueado: boolean;
  plantilla: { origen: 'biblioteca' | 'dinamica' | 'libre'; id?: string; familia: string };
  fondo: Fondo;                           // color o foto
  elementos: (HuecoFoto | Texto | Forma)[];
  alternativas?: string[];                // ids en caché local, no se sincronizan
  puntuacion?: Record<string, number>;
}

interface HuecoFoto {
  tipo: 'foto'; id: string;
  x: Mm; y: Mm; ancho: Mm; alto: Mm; giro: number; z: number;
  fotoId: string | null;
  encuadre: { cx: number; cy: number; escala: number; giro: number }; // normalizado a la foto
  borde?: { grosor: Mm; color: Color }; aSangre: boolean; libre: boolean;
}
```

### 4.2 Tablas en el esquema `albumes`

| Tabla | Contenido principal |
|---|---|
| `miembros` | `user_id` (de auth.users) y rol. **Lista blanca**: aunque el proyecto tenga otros usuarios, solo los de esta tabla ven algo. |
| `perfiles_laboratorio` | Kitoli, DreamBooksPro: productos con medidas, sangrado, zona segura, pliegue, fórmula del lomo, formato, perfil de color, patrón de nombres. Editables. |
| `proyectos` | título, cliente (nombre, email), fecha del evento, **estado** (`pendiente`, `en_edicion`, `en_revision`, `aprobado`, `finalizado`), producto, nº de pliegos, nombre de la carpeta local (pista para reconectar). |
| `historial_estados` | Auditoría de cambios de estado. |
| `fotos` | Huella local (nombre + tamaño + fecha + hash parcial), dimensiones, hora de captura, cámara, valoración, capítulo y `analisis` (jsonb: cajas de caras normalizadas, color, nitidez, pHash). **Sin píxeles ni descriptores faciales**: solo rectángulos. |
| `maquetas` | Documento actual del proyecto + `revision` para concurrencia optimista. |
| `versiones` | Instantánea inmutable cada vez que se envía al cliente (v1, v2…), con resumen de cambios. |
| `enlaces_revision` | `token_hash` (SHA-256 de un token aleatorio de 256 bits; el token en claro nunca se guarda), versión, caducidad, `revocado_en`, último acceso. |
| `comentarios` | versión, pliego, hueco opcional, posición x/y normalizada (chincheta sobre la foto), texto, autor, estado (abierto/resuelto), respuestas. |
| `aprobaciones` | versión, pliego (o nulo = aprobación final), nombre de quien aprueba, fecha. |
| `notificaciones` | Cola de emails pendientes/enviados (con agrupación para no mandar un email por comentario). |
| `plantillas_usuario` | Pliegos guardados como plantilla propia. |

**Seguridad**
- RLS activado en todas. Políticas solo para `authenticated` que esté en `miembros` (función `albumes.es_miembro()`).
- `anon` sin permisos sobre el esquema. El cliente del proofing **nunca** consulta tablas: habla con la Edge Function `albumes-revision`, que valida el hash del token, comprueba revocación/caducidad y devuelve solo esa versión con URLs firmadas de 10 minutos.
- Bucket `albumes-revision` privado: `proyecto/version/pliego.webp` (2400 px de lado largo, WebP).
- La `service_role` solo existe dentro de las Edge Functions (Supabase la inyecta allí). Nunca en Netlify ni en el navegador.
- Migraciones en `supabase/migrations` con prefijo `albumes_`; incluyo `retirar_albumes.sql` (borra esquema, bucket y funciones) para deshacerlo todo.

---

## 5. Editor (fase 2)

- **Disposición**: panel de fotos (izquierda, virtualizado, filtros *usadas / sin usar / repetidas en el álbum / similares / por capítulo / por valoración*), lienzo del pliego (centro), tira de pliegos (abajo), inspector (derecha). Vista general a pantalla completa con todos los pliegos y reordenación arrastrando.
- **Lienzo** en DOM con transformaciones de GPU sobre las vistas de 2048 px; los arrastres no pasan por React (estado transitorio) y solo se confirma al soltar → una sola entrada en el historial.
- **Operaciones**: arrastrar a hueco, intercambiar (soltar sobre otra foto), reencuadrar dentro del hueco, zoom, giro, modo libre, textos, fondos, bordes, a sangre, doble página, portada con lomo, alternativas del pliego (rueda de opciones), bloquear y regenerar el resto.
- **Deshacer/rehacer** con parches de Immer agrupados por gesto, 300 pasos.
- **Autoguardado**: IndexedDB en cada cambio; Supabase con retardo de 1,5 s y control de revisión.
- **Importación**: cientos de fotos en el pool de workers; primero la miniatura EXIF incrustada (aparece al instante), luego miniatura y vista propias en OPFS, después el análisis. Barra de progreso no bloqueante.
- **Reconectar carpeta**: el permiso de la carpeta se guarda; si se movió, se busca por huella.
- **Atajos** (propuesta): `⌘Z / ⇧⌘Z` deshacer/rehacer · `←/→` pliego anterior/siguiente · `G` vista general · `A` alternativas · `L` bloquear · `R` regenerar pliego · `F` modo libre · `T` texto · `X` intercambiar · `⌫` vaciar hueco · `+ / −` zoom del encuadre · `[ ]` girar · `Espacio` previsualizar a pantalla completa · `⌘E` exportar.

## 6. Producción (fase 3; PSD en fase 5)

- **Perfiles de laboratorio** editables con tus plantillas reales (no invento medidas).
- **Exportación** en worker, pliego a pliego para no agotar memoria: originales a resolución completa, remuestreo de calidad, JPEG mozjpeg (4:4:4), **300 ppp en la cabecera, perfil ICC incrustado** (sRGB o el que pida cada laboratorio; si piden otro espacio, conversión con lcms en WASM), nombres según patrón del perfil, escritura directa en la carpeta que elijas.
- **Avisos previos**: baja resolución (ppp efectivos), huecos vacíos, caras en el pliegue o cortadas, fotos repetidas, elementos fuera de la zona segura, textos fuera de zona segura, lomo con texto que no cabe.

## 7. Proofing (fase 4)

- Ruta `/r/<token>` en un chunk separado, ligero y pensado para móvil.
- Álbum con paso de páginas (gestos, 3D CSS), zoom por pliego, comentarios con chincheta sobre la foto, aprobación por pliego y aprobación final con nombre.
- Historial de versiones con los pliegos cambiados resaltados.
- Panel del estudio: comentarios en contexto sobre el pliego en el editor, marcar resuelto, revocar enlace, generar nueva versión.
- Email al estudio cuando el cliente comenta (agrupado) o aprueba.

## 8. Diseño

- **Tipografía**: Fraunces para títulos y números de pliego; Instrument Sans para la interfaz.
- **Paleta**: base beige (≈ `#F4EEE6` / `#EAE1D5`), tinta cálida oscura para texto (≈ `#2A241F`), acento arcilla `#B89576` y una arcilla más profunda para texto sobre claro (el `#B89576` sobre beige no alcanza contraste legible en letra pequeña). Alrededor del pliego, un gris cálido neutro para juzgar color sin dominantes; modo oscuro opcional para la sala de edición.
- **Movimiento**: transiciones de entrada de pliegos, intercambio de fotos con FLIP, apertura de alternativas en abanico, paso de página en el proofing. Todo con `transform/opacity`, respetando `prefers-reduced-motion`.

---

## 9. Plan por fases

Cada fase termina **desplegada en Netlify, probada en navegador con capturas (Playwright) y con lista de pendientes**.

### Fase 0 · Cimientos (corta)
Repositorio privado, Vite + React + TS estricto, lint, Vitest, Playwright, GitHub Actions, Netlify (producción en `main`, previews por rama), tokens de diseño y tipografías. Inspección en solo lectura de Supabase y propuesta de migración (sin aplicarla).

### Fase 1 · Motor de maquetación + pantalla de evaluación ⭐
- Motor completo (sección 3) con pruebas.
- Análisis local: EXIF/XMP, caras, saliencia, color, pHash, en workers.
- **Pantalla de evaluación** (funciona 100 % en local; **no necesita Supabase**): eliges una carpeta de tu Mac → importa y analiza → defines pliegos (global o por capítulo) → genera el álbum. Ves todos los pliegos, superposiciones conmutables (caras, pliegue, zona segura, % de recorte), desglose de puntuación por pliego, alternativas, bloquear y regenerar, deslizadores de pesos, comparación A/B de dos configuraciones, y un botón **👍 / 👎 con nota por pliego** que se exporta como JSON (sin imágenes) para que yo ajuste el motor con tu criterio.
- **No paso a la fase 2 hasta que me digas que los diseños te gustan.**

### Fase 2 · Editor + puente Supabase
Migración del esquema `albumes` (tras tu visto bueno), acceso del estudio, proyectos con estados, capítulos, panel de fotos con filtros, vista de pliego y general, todas las operaciones del editor, deshacer/rehacer, autoguardado, atajos.

### Fase 3 · Producción
Perfiles Kitoli y DreamBooksPro con tus plantillas, portada con lomo exacta, avisos previos, exportación JPG 300 ppp con ICC.

### Fase 4 · Proofing
Enlaces revocables, visor móvil, comentarios con chincheta, aprobaciones, versiones, emails.

### Fase 5 · Ampliaciones
PSD por capas, ajuste automático de pesos con tus 👍/👎 acumulados, plantillas propias compartidas y, si te interesa, enlace con tus proyectos de Fotostudio (crear el álbum desde la ficha del cliente).

---

## 10. Riesgos y decisiones abiertas

| Tema | Detalle |
|---|---|
| Exponer el esquema `albumes` en la API | supabase-js solo puede consultar esquemas expuestos. **Opción A (recomendada)**: añadir `albumes` a *Exposed schemas* (cambio aditivo de configuración, no afecta a lo existente) → requiere tu permiso expreso. **Opción B**: no tocar nada de la configuración y hacer todo a través de Edge Functions con conexión directa → más código y algo más de latencia. |
| Políticas de Storage | Las políticas del bucket se añaden a `storage.objects` (nuevas, con prefijo, filtradas por `bucket_id`); no se modifica ninguna existente. Alternativa: subir solo mediante URLs firmadas emitidas por la Edge Function, sin añadir ninguna política. |
| Solo Chrome/Edge en el editor | Requisito de File System Access API. El proofing funciona en cualquier navegador. |
| Otro ordenador | Las miniaturas viven en el Mac; en otro equipo hay que reconectar la carpeta con los originales. |
| Detección de caras | Caras muy pequeñas en fotos de grupo; se decide el modelo midiendo con tus fotos en la fase 1. |
| Perfil de color | Canvas trabaja en sRGB; si algún laboratorio exige otro espacio, se añade conversión con lcms (WASM). |

---

## 11. Supabase: plan del puente

La revisión del proyecto existente se hizo en solo lectura el 2 de diciembre de 2026. No existe ningún esquema `albumes`, así que no hay colisión. Los detalles de la revisión se han comunicado en privado y no se guardan en el repositorio.

### Migración `albumes_0001` (se aplicará al empezar la fase 2)
1. `CREATE SCHEMA albumes;` y tipos enumerados (`estado_proyecto`).
2. Tablas de §4.2 con `ENABLE ROW LEVEL SECURITY` en todas.
3. Función `albumes.es_miembro()` (`SECURITY DEFINER`, `search_path` fijo) y políticas solo para `authenticated` que estén en `albumes.miembros`.
4. `GRANT USAGE ON SCHEMA albumes TO authenticated;` y nada para `anon`.
5. Bucket privado `albumes-revision`, con políticas nuevas en `storage.objects` con prefijo `albumes_` y filtradas por `bucket_id`.
6. Añadir `albumes` a *Exposed schemas* (opción A, aprobada).
7. Crear el usuario del estudio en Auth y darlo de alta en `albumes.miembros`.
8. Edge Functions `albumes-revision` (proofing por token) y `albumes-notificar` (emails con **Resend**). La clave de Resend irá como secreto de la función, nunca en el navegador.
9. Script de retirada total `supabase/migrations/retirar_albumes.sql`.

### Decisiones confirmadas
- Modos «todas las fotos» y «selección automática»: ambos están implementados en el motor.
- Emails con Resend (habrá que verificar el dominio con unos registros DNS).
- Netlify: sitio `maquetador-mb`.
- Plantillas de laboratorio: antes de la fase de producción se buscarán las especificaciones públicas de Kitoli y DreamBooksPro para validarlas. No se usarán medidas inventadas.
