-- Cuánto baja hoy el precio del producto, de 0 a 1, con el mayor de sus descuentos que valen hoy: el
-- suyo y los de sus categorías, como en catalogo. null si hoy no tiene. Un monto igual o mayor que el
-- precio no se aplica. PostgREST la usa como una columna más: ordena la tabla del panel por "Mayor
-- descuento".
create function public.descuento_de_hoy(p public.productos)
returns numeric
language sql
stable
security invoker
set search_path = ''
as $$
  select max(p.precio_centimos - r.rebajado) / p.precio_centimos
  from (
    -- Como en lib/descuento.ts: el porcentaje se redondea al céntimo.
    select coalesce(round(p.precio_centimos * (100 - d.porcentaje) / 100.0), p.precio_centimos - d.centimos) as rebajado
    from (
      select p.descuento_porcentaje as porcentaje, p.descuento_centimos as centimos,
        p.descuento_desde as desde, p.descuento_hasta as hasta
      union all
      select c.descuento_porcentaje, c.descuento_centimos, c.descuento_desde, c.descuento_hasta
      from public.productos_categorias pc
      join public.categorias c on c.id = pc.categoria_id
      where pc.producto_id = p.id
    ) d
    where (d.porcentaje is not null or d.centimos is not null)
      and (now() at time zone 'America/Lima')::date
        between coalesce(d.desde, '-infinity') and coalesce(d.hasta, 'infinity')
  ) r
  where r.rebajado > 0;
$$;
