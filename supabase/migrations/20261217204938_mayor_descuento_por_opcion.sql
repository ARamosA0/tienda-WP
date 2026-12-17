-- Cuánto baja hoy el precio del producto, de 0 a 1: la mayor rebaja entre sus opciones, cada una con
-- el mayor de los descuentos que valen hoy (el suyo y los de sus categorías). Igual que el catálogo,
-- que aplica el descuento al precio de cada opción. null si hoy no tiene. Un monto igual o mayor que un
-- precio no se aplica a ese precio. Antes se calculaba solo sobre el precio del producto: un monto
-- mayor que ese, pero menor que el de una variante, no contaba.
create or replace function public.descuento_de_hoy(p public.productos)
returns numeric
language sql
stable
security invoker
set search_path = ''
as $$
  select max((o.precio - r.rebajado) / o.precio)
  from (
    -- Los precios que se venden, como opcionesDe en el catálogo: el del producto si no tiene variantes;
    -- si tiene, el de cada variante sin subvariantes y el de cada subvariante, con el de arriba si no tiene.
    select coalesce(s.precio_centimos, v.precio_centimos, p.precio_centimos) as precio
    from public.variantes v
    left join public.variantes s on s.variante_id = v.id
    where v.producto_id = p.id and v.variante_id is null
    union all
    select p.precio_centimos
    where not exists (select 1 from public.variantes v where v.producto_id = p.id)
  ) o
  cross join lateral (
    -- Como en lib/descuento.ts: el porcentaje se redondea al céntimo. En numeric: en integer se
    -- desborda con precios altos.
    select coalesce(round(o.precio::numeric * (100 - d.porcentaje) / 100), o.precio - d.centimos) as rebajado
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
