-- Reglas de las variantes. La app las revisa antes de guardar, para decir cuál corregir
-- (lib/variantes.ts); aquí quedan por si algo llega sin pasar por ella.
alter table public.variantes
  add constraint variantes_nombre_no_vacio check (btrim(nombre) <> ''),
  add constraint variantes_precio_positivo check (precio_centimos > 0);

-- Sin repetir en el mismo nivel (las variantes de un producto, o las subvariantes de una
-- variante), sin importar mayúsculas ni espacios alrededor.
create unique index variantes_nombre_unico
  on public.variantes (producto_id, coalesce(variante_id, 0), lower(btrim(nombre)));
