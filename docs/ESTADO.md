# Estado del maquetador · 2 de diciembre de 2026

**Producción:** https://maquetador-mb.netlify.app (Chrome de escritorio para el estudio; cualquier navegador para el cliente)

## Qué hay
### Motor (rehecho tras la primera prueba)
- Las páginas se **llenan siempre**: a sangre o con margen fino uniforme, con separaciones constantes. Las composiciones con aire solo se usan en el estilo «Con aire».
- No deja páginas en blanco en los estilos llenos. Antes que eso usa la doble página. Una cara en el pliegue se trata como inaceptable.
- Modos «usar todas» y «seleccionar las mejores». Capítulos por subcarpetas, con pliegos por capítulo automáticos o fijados a mano.

### Proyectos (inicio)
- Lista de proyectos locales y en la nube, filtros por estado (pendiente, en edición, en revisión, aprobado, finalizado), búsqueda y borrado.
- Nuevo proyecto: título, cliente, formato provisional y estilo.
- Acceso del estudio con Supabase Auth. Solo pueden entrar los emails dados de alta en `albumes.miembros`.

### Editor manual
- Panel de fotos con filtros: todas, sin usar, usadas y repetidas en el álbum, además de por capítulo.
- Arrastrar una foto a un hueco la coloca; soltarla en el fondo del pliego la añade y el pliego se recompone solo. La miniatura indica en qué pliego está cada foto.
- **Reencuadre**: arrastrar dentro de la foto, rueda o teclas `+`/`−` para el zoom. Las caras se tienen en cuenta al colocar.
- **Intercambio** arrastrando el asa ⠿ de un hueco a otro.
- **Modo libre** (`F`): mover y redimensionar con imanes a bordes, pliegue, zona segura y otros huecos.
- Giro, borde con color, traer al frente, vaciar hueco, quitar y recomponer.
- Textos con Fraunces o Instrument, tamaño, color, alineación y cursiva. Fondo del pliego.
- Alternativas del motor por pliego (`A`), recomponer (`R`), bloquear (`L`), duplicar, borrar y añadir pliegos.
- Vista general (`G`) y tira inferior, las dos reordenables arrastrando.
- Deshacer y rehacer (`⌘Z` / `⇧⌘Z`) agrupando cada gesto.
- Autoguardado en el equipo y sincronización con la nube cuando hay sesión.

### Revisión del cliente (proofing)
- «Enviar a revisión» genera en el navegador vistas JPEG de 2400 px de cada pliego, las sube, crea la versión y un enlace privado de 256 bits (en la base solo se guarda su hash). El enlace se puede revocar o regenerar.
- Vista del cliente, pensada para móvil:
  - paso de página en 3D, con deslizamiento o flechas;
  - comentarios marcados con chincheta sobre la foto;
  - aprobación por pliego y aprobación final con nombre;
  - historial de versiones.
- El estudio ve los comentarios y aprobaciones, marca comentarios como resueltos y salta al pliego comentado. La aprobación final pasa el proyecto a «Aprobado».
- Avisos por email con Resend: falta poner la clave (ver más abajo). Mientras tanto quedan registrados en `albumes.notificaciones`.

### Supabase (puente aislado)
- Esquema `albumes` con RLS en todas las tablas y **sin acceso desde la API pública**. Todo pasa por las Edge Functions `albumes-api` (estudio) y `albumes-revision` (cliente, con token).
- Bucket privado `albumes-revision`. No se ha modificado nada que ya existiera en el proyecto.
- Para retirarlo todo: `supabase/retirar_albumes.sql`.

## Pruebas
- `npm test`: 23 pruebas del motor (unitarias y de propiedades).
- `CLAVE_PRUEBAS=… node scripts/e2e.cjs <url> <carpeta> <salida>`: flujo completo en el navegador. Se ha pasado en producción sin errores de consola (107 fotos importadas en 9 s).
- Capturas: `docs/capturas/fase-2/`.

## Pendiente
1. **Clave de Resend** como secreto de las Edge Functions (`RESEND_API_KEY`) y, opcionalmente, `RESEND_FROM` con un remitente de tu dominio verificado.
2. Portada con lomo: el modelo ya guarda el ancho del lomo, pero falta su editor.
3. Producción: perfiles de laboratorio (Kitoli, DreamBooksPro), exportación JPG a 300 ppp con ICC, avisos previos y, más adelante, PSD por capas.
4. Mejoras del motor: detectar caras pequeñas por mosaicos y aprender pesos de tus valoraciones.
5. Mostrar las chinchetas de los comentarios del cliente dentro del lienzo del editor (hoy aparecen en el panel de revisión).
