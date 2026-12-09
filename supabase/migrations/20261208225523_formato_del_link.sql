-- El link de la tienda va en la dirección (plataforma.com/mi-tienda): solo
-- minúsculas sin tildes, números y guiones.
alter table public.tiendas
  add constraint tiendas_slug_formato check (slug ~ '^[a-z0-9-]+$');
