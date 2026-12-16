-- Una subvariante es una variante dentro de otra: por ejemplo, la talla M dentro del color Rojo.
-- variante_id es la variante a la que pertenece; en las variantes queda vacío.
alter table public.variantes
  add column variante_id bigint references public.variantes (id) on delete cascade;

create index variantes_variante_id_idx on public.variantes (variante_id);

grant insert (variante_id) on public.variantes to authenticated;
