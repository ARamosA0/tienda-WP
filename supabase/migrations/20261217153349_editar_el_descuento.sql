-- El dueño pone, cambia o quita el descuento de sus productos.
grant insert (descuento_centimos), update (descuento_porcentaje, descuento_centimos) on public.productos to authenticated;

-- Igual que antes, y con el descuento de monto fijo.
drop function public.agregar_producto(bigint, text, text, integer, text, jsonb, bigint[], smallint);

create function public.agregar_producto(
  en_tienda bigint,
  nombre text,
  descripcion text,
  precio_centimos integer,
  foto text,
  variantes jsonb,
  categorias bigint[] default '{}',
  descuento_porcentaje smallint default null,
  descuento_centimos integer default null
)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  nuevo bigint;
begin
  insert into public.productos (tienda_id, nombre, descripcion, precio_centimos, foto, descuento_porcentaje, descuento_centimos)
    values (en_tienda, nombre, descripcion, precio_centimos, foto, descuento_porcentaje, descuento_centimos)
    returning id into nuevo;
  perform public.guardar_variantes(nuevo, variantes);
  insert into public.productos_categorias (producto_id, categoria_id, tienda_id)
    select nuevo, categoria, en_tienda from unnest(categorias) as categoria;
  return nuevo;
end;
$$;

-- Igual que antes, y datos puede traer el descuento (descuento_porcentaje y descuento_centimos).
create or replace function public.editar_producto(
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
    foto = case when datos ? 'foto' then datos ->> 'foto' else p.foto end,
    descuento_porcentaje = case when datos ? 'descuento_porcentaje' then (datos ->> 'descuento_porcentaje')::smallint else p.descuento_porcentaje end,
    descuento_centimos = case when datos ? 'descuento_centimos' then (datos ->> 'descuento_centimos')::integer else p.descuento_centimos end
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
