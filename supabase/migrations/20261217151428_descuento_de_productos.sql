alter table public.productos add column descuento_porcentaje smallint;

-- Igual que antes, y en cada producto sus descuentos (descuentos), como { porcentaje, centimos }.
create or replace function public.catalogo(slug_tienda text)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'whatsapp', t.whatsapp,
    'categorias', coalesce(
      (
        select json_agg(json_build_object('id', c.id, 'nombre', c.nombre) order by c.nombre)
        from public.categorias c
        where c.tienda_id = t.id
          and exists (
            select 1
            from public.productos_categorias pc
            join public.productos p on p.id = pc.producto_id
            where pc.categoria_id = c.id and p.activo
          )
      ),
      '[]'::json
    ),
    'productos', coalesce(
      (
        select json_agg(
          json_build_object(
            'id', p.id,
            'nombre', p.nombre,
            'descripcion', p.descripcion,
            'precio_centimos', p.precio_centimos,
            'foto', p.foto,
            'descuentos', (
              select coalesce(json_agg(d), '[]'::json)
              from (select p.descuento_porcentaje as porcentaje, null::integer as centimos) d
              where d.porcentaje is not null
            ),
            'categoria_ids', coalesce(
              (select json_agg(pc.categoria_id) from public.productos_categorias pc where pc.producto_id = p.id),
              '[]'::json
            ),
            'variantes', coalesce(
              (
                select json_agg(
                  json_build_object(
                    'id', v.id,
                    'nombre', v.nombre,
                    'variante_id', v.variante_id,
                    'precio_centimos', v.precio_centimos,
                    'descripcion', v.descripcion
                  )
                  order by v.orden
                )
                from public.variantes v
                where v.producto_id = p.id
              ),
              '[]'::json
            )
          )
          order by p.id
        )
        from public.productos p
        where p.tienda_id = t.id and p.activo
      ),
      '[]'::json
    )
  )
  from public.tiendas t
  where t.slug = slug_tienda;
$$;
