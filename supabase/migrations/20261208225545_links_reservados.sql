-- Estos links son páginas de la plataforma (o lo serán): una tienda con ese
-- link nunca se vería, porque la página de la plataforma tiene prioridad.
alter table public.tiendas
  add constraint tiendas_slug_reservado
  check (slug not in ('registro', 'entrar', 'panel', 'admin', 'api'));
