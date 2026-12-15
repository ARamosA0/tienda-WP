-- Cada variante y subvariante puede tener su precio y su descripción. Sin precio (null),
-- cuesta lo de arriba: la subvariante, lo que su variante; la variante, lo que el producto.
alter table public.variantes
  add column precio_centimos integer,
  add column descripcion text not null default '';

grant insert (precio_centimos, descripcion) on public.variantes to authenticated;

-- Igual que antes, y cada variante con su precio y su descripción.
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
