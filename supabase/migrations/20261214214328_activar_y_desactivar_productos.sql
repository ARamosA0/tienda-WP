-- Un producto desactivado no se ve en el catálogo, pero sigue en el panel de su dueño.
-- Todos empiezan activos, también los que ya existen.
alter table public.productos add column activo boolean not null default true;
grant update (activo) on public.productos to authenticated;

-- Igual que antes, pero solo con los productos activos.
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
            'foto', p.foto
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
