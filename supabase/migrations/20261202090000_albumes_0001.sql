-- Maquetador · esquema aislado «albumes»
-- No modifica nada existente. Todo el acceso pasa por las Edge Functions
-- albumes-api y albumes-revision (conexión de servidor); anon y authenticated
-- no tienen permisos sobre el esquema y RLS está activo en todas las tablas.

create schema if not exists albumes;
revoke all on schema albumes from public;
revoke all on schema albumes from anon, authenticated;

create type albumes.estado_proyecto as enum ('pendiente', 'en_edicion', 'en_revision', 'aprobado', 'finalizado');

create table albumes.miembros (
  email text primary key check (email = lower(email)),
  user_id uuid unique,
  rol text not null default 'editor' check (rol in ('editor', 'admin')),
  creado timestamptz not null default now()
);

create table albumes.ajustes (
  clave text primary key,
  valor jsonb not null,
  actualizado timestamptz not null default now()
);

create table albumes.perfiles_laboratorio (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  productos jsonb not null default '[]',
  actualizado timestamptz not null default now()
);

create table albumes.proyectos (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (length(titulo) between 1 and 200),
  cliente_nombre text,
  cliente_email text,
  fecha date,
  estado albumes.estado_proyecto not null default 'pendiente',
  documento jsonb not null default '{}',
  revision integer not null default 0,
  creado_por uuid,
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create index on albumes.proyectos (actualizado desc);

create table albumes.historial_estados (
  id bigint generated always as identity primary key,
  proyecto_id uuid not null references albumes.proyectos (id) on delete cascade,
  de albumes.estado_proyecto,
  a albumes.estado_proyecto not null,
  por text,
  fecha timestamptz not null default now()
);
create index on albumes.historial_estados (proyecto_id, fecha desc);

create table albumes.versiones (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references albumes.proyectos (id) on delete cascade,
  numero integer not null,
  documento jsonb not null,
  pliegos jsonb not null default '[]',
  nota text,
  publicada boolean not null default false,
  creado timestamptz not null default now(),
  unique (proyecto_id, numero)
);

create table albumes.enlaces_revision (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null references albumes.proyectos (id) on delete cascade,
  token_hash text not null unique,
  creado timestamptz not null default now(),
  caduca timestamptz,
  revocado_en timestamptz,
  ultimo_acceso timestamptz
);
create index on albumes.enlaces_revision (proyecto_id);

create table albumes.comentarios (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references albumes.versiones (id) on delete cascade,
  pliego_id text not null,
  x real check (x between 0 and 1),
  y real check (y between 0 and 1),
  texto text not null check (length(texto) between 1 and 4000),
  autor text not null check (autor in ('cliente', 'estudio')),
  nombre text check (length(nombre) <= 120),
  estado text not null default 'abierto' check (estado in ('abierto', 'resuelto')),
  padre_id uuid references albumes.comentarios (id) on delete cascade,
  creado timestamptz not null default now()
);
create index on albumes.comentarios (version_id, pliego_id);

create table albumes.aprobaciones (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references albumes.versiones (id) on delete cascade,
  pliego_id text,
  nombre text not null check (length(nombre) between 1 and 120),
  creado timestamptz not null default now(),
  unique nulls not distinct (version_id, pliego_id)
);

create table albumes.notificaciones (
  id bigint generated always as identity primary key,
  proyecto_id uuid references albumes.proyectos (id) on delete cascade,
  tipo text not null,
  datos jsonb not null default '{}',
  estado text not null default 'pendiente' check (estado in ('pendiente', 'enviada', 'error', 'sin_configurar')),
  error text,
  creado timestamptz not null default now(),
  enviado timestamptz
);

-- RLS en todas las tablas, sin políticas: nadie accede desde la API pública.
alter table albumes.miembros enable row level security;
alter table albumes.ajustes enable row level security;
alter table albumes.perfiles_laboratorio enable row level security;
alter table albumes.proyectos enable row level security;
alter table albumes.historial_estados enable row level security;
alter table albumes.versiones enable row level security;
alter table albumes.enlaces_revision enable row level security;
alter table albumes.comentarios enable row level security;
alter table albumes.aprobaciones enable row level security;
alter table albumes.notificaciones enable row level security;

-- Bucket privado para las vistas de revisión (solo lo usan las Edge Functions con la clave de servicio).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('albumes-revision', 'albumes-revision', false, 8388608, array['image/jpeg', 'image/webp'])
on conflict (id) do nothing;
