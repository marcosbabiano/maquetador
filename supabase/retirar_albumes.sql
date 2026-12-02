-- Retirada total del puente del maquetador (no afecta a nada más del proyecto).
-- 1) Vaciar el bucket desde el panel de Storage (o con la API) antes de borrarlo.
-- 2) Borrar las Edge Functions albumes-api y albumes-revision desde el panel.
-- 3) Ejecutar:
delete from storage.buckets where id = 'albumes-revision';
drop schema if exists albumes cascade;
