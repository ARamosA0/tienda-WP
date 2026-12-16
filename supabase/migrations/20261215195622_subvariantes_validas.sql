-- Una subvariante va dentro de una variante del mismo producto, y no dentro de otra
-- subvariante: así hay solo dos niveles. Mira otra fila, por eso no cabe en un check.
create function public.revisar_subvariante()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.variante_id is not null and not exists (
    select 1 from public.variantes
    where id = new.variante_id and producto_id = new.producto_id and variante_id is null
  ) then
    raise exception using
      errcode = 'check_violation',
      message = 'No cumple "variantes_subvariante_valida": una subvariante va dentro de una variante del mismo producto.';
  end if;
  return new;
end;
$$;

create trigger variantes_subvariante_valida
  before insert or update of producto_id, variante_id on public.variantes
  for each row execute function public.revisar_subvariante();
