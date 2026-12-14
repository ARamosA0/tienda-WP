-- Fecha de subida: la tabla del panel la muestra y ordena por ella. La pone la
-- base de datos; el dueño no la envía (no tiene permiso de insertar la columna).
alter table public.productos add column creado_en timestamptz not null default now();
