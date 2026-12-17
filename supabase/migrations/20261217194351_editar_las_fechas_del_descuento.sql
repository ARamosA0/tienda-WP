-- El dueño cambia las fechas del descuento de sus productos.
grant update (descuento_desde, descuento_hasta) on public.productos to authenticated;

-- Igual que antes, y datos puede traer las fechas del descuento (descuento_desde y descuento_hasta).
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
    descuento_centimos = case when datos ? 'descuento_centimos' then (datos ->> 'descuento_centimos')::integer else p.descuento_centimos end,
    descuento_desde = case when datos ? 'descuento_desde' then (datos ->> 'descuento_desde')::date else p.descuento_desde end,
    descuento_hasta = case when datos ? 'descuento_hasta' then (datos ->> 'descuento_hasta')::date else p.descuento_hasta end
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
