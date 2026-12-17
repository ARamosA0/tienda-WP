-- El dueño pone las fechas del descuento al agregar el producto.
grant insert (descuento_desde, descuento_hasta) on public.productos to authenticated;

-- Igual que antes, y con las fechas del descuento.
drop function public.agregar_producto(bigint, text, text, integer, text, jsonb, bigint[], smallint, integer);

create function public.agregar_producto(
  en_tienda bigint,
  nombre text,
  descripcion text,
  precio_centimos integer,
  foto text,
  variantes jsonb,
  categorias bigint[] default '{}',
  descuento_porcentaje smallint default null,
  descuento_centimos integer default null,
  descuento_desde date default null,
  descuento_hasta date default null
)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  nuevo bigint;
begin
  insert into public.productos (
    tienda_id, nombre, descripcion, precio_centimos, foto,
    descuento_porcentaje, descuento_centimos, descuento_desde, descuento_hasta
  ) values (
    en_tienda, nombre, descripcion, precio_centimos, foto,
    descuento_porcentaje, descuento_centimos, descuento_desde, descuento_hasta
  )
  returning id into nuevo;
  perform public.guardar_variantes(nuevo, variantes);
  insert into public.productos_categorias (producto_id, categoria_id, tienda_id)
    select nuevo, categoria, en_tienda from unnest(categorias) as categoria;
  return nuevo;
end;
$$;
