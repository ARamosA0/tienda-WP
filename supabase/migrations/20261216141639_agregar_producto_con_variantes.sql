-- Agrega un producto con sus variantes en una sola transacción: si las variantes no se pueden
-- guardar, el producto tampoco, y no queda en el catálogo sin ellas. Devuelve su id.
-- Con los permisos del dueño (security invoker): valen las reglas de acceso.
create function public.agregar_producto(
  en_tienda bigint,
  nombre text,
  descripcion text,
  precio_centimos integer,
  foto text,
  variantes jsonb
)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  nuevo bigint;
begin
  insert into public.productos (tienda_id, nombre, descripcion, precio_centimos, foto)
    values (en_tienda, nombre, descripcion, precio_centimos, foto)
    returning id into nuevo;
  perform public.guardar_variantes(nuevo, variantes);
  return nuevo;
end;
$$;
