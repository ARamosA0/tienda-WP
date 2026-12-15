-- Igual que antes, y cada producto con sus variantes y subvariantes, en el orden del dueño.
create or replace function public.catalogo(slug_tienda text)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'whatsapp', t.whatsapp,
    'productos', coalesce(
      (
        select json_agg(
          json_build_object(
            'id', p.id,
            'nombre', p.nombre,
            'descripcion', p.descripcion,
            'precio_centimos', p.precio_centimos,
            'foto', p.foto,
            'variantes', coalesce(
              (
                select json_agg(
                  json_build_object('id', v.id, 'nombre', v.nombre, 'variante_id', v.variante_id)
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
