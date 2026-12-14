-- No hay directorio de tiendas: con la clave pública ya no se pueden listar
-- las tablas. El catálogo se lee tienda por tienda con catalogo(slug), que
-- devuelve solo lo que el catálogo muestra. Una columna nueva en tiendas o
-- productos no queda pública hasta que se agregue aquí.
drop policy "catálogo público: leer tiendas" on public.tiendas;
drop policy "catálogo público: leer productos" on public.productos;
revoke all on public.tiendas, public.productos from anon, authenticated;

-- Devuelve { whatsapp, productos: [...] } o null si el slug no existe.
-- security definer: corre con los permisos de su dueño, porque anon ya no
-- puede leer las tablas.
create function public.catalogo(slug_tienda text)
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
            'foto_url', p.foto_url
          )
          order by p.id
        )
        from public.productos p
        where p.tienda_id = t.id
      ),
      '[]'::json
    )
  )
  from public.tiendas t
  where t.slug = slug_tienda;
$$;

revoke execute on function public.catalogo(text) from public;
grant execute on function public.catalogo(text) to anon, authenticated;
