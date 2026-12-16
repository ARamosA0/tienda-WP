-- Edita un producto, sus variantes y sus categorías en una sola transacción: si algo no se puede
-- guardar, todo queda como estaba. Antes se guardaban por separado, y si fallaban las
-- categorías quedaban las variantes nuevas con el producto viejo.
-- datos: solo los campos que cambiaron (nombre, descripcion, precio_centimos, foto). Un campo con
-- null se guarda como null y lo rechaza su regla. variantes y categorias: null si no cambiaron.
-- quitadas: como en guardar_variantes. Devuelve false si el producto ya no existe, o es de otra
-- tienda (la regla de acceso no lo deja ver).
-- El update va primero: bloquea el producto hasta terminar, y dos guardados del mismo producto van
-- uno detrás de otro. Si se cruzaban, las categorías podían quedar mezcladas con las del otro.
create function public.editar_producto(
  en_producto bigint,
  datos jsonb,
  variantes jsonb,
  quitadas bigint[],
  categorias bigint[]
) returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.productos p set
    nombre = case when datos ? 'nombre' then datos ->> 'nombre' else p.nombre end,
    descripcion = case when datos ? 'descripcion' then datos ->> 'descripcion' else p.descripcion end,
    precio_centimos = case when datos ? 'precio_centimos' then (datos ->> 'precio_centimos')::integer else p.precio_centimos end,
    foto = case when datos ? 'foto' then datos ->> 'foto' else p.foto end
  where p.id = en_producto;
  if not found then
    return false;
  end if;
  if variantes is not null then
    perform public.guardar_variantes(en_producto, variantes, quitadas);
  end if;
  if categorias is not null then
    perform public.guardar_categorias(en_producto, categorias);
  end if;
  return true;
end;
$$;
