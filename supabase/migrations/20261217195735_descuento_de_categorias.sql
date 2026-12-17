-- El descuento de una categoría, con las mismas reglas que el de un producto.
alter table public.categorias
  add column descuento_porcentaje smallint,
  add column descuento_centimos integer,
  add column descuento_desde date,
  add column descuento_hasta date,
  add constraint categorias_descuento_porcentaje_valido check (descuento_porcentaje between 1 and 99),
  add constraint categorias_descuento_monto_positivo check (descuento_centimos > 0),
  add constraint categorias_descuento_fechas_en_orden check (descuento_hasta >= descuento_desde);

-- Igual que antes, y en descuentos también los de las categorías del producto que valen hoy. El
-- catálogo aplica en cada precio solo el mayor (lib/descuento.ts).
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
              select coalesce(json_agg(json_build_object('porcentaje', d.porcentaje, 'centimos', d.centimos)), '[]'::json)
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
