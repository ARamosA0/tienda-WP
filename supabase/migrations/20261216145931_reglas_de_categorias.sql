-- El nombre de una categoría no puede quedar vacío ni repetirse en su tienda, sin importar
-- mayúsculas ni espacios alrededor. La app traduce cada regla a un mensaje.
alter table public.categorias
  add constraint categorias_nombre_no_vacio check (btrim(nombre) <> '');

create unique index categorias_nombre_unico on public.categorias (tienda_id, lower(btrim(nombre)));
