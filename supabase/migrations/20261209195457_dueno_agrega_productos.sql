-- El dueño agrega productos a su tienda y los ve en su panel. Las demás
-- tiendas siguen sin poder leerse (el catálogo público va por catalogo(slug)).

-- El dueño necesita el id de su tienda: es el tienda_id de sus productos y la
-- carpeta de sus fotos. La regla "dueño: ver su tienda" ya lo limita a la suya.
grant select (id) on public.tiendas to authenticated;

grant select on public.productos to authenticated;
grant insert (tienda_id, nombre, descripcion, precio_centimos, foto_url)
  on public.productos to authenticated;

create policy "dueño: ver sus productos" on public.productos
  for select to authenticated
  using (
    tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid()))
  );

-- La app envía el tienda_id: solo se acepta el de la tienda del dueño con sesión.
create policy "dueño: agregar productos a su tienda" on public.productos
  for insert to authenticated
  with check (
    tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid()))
  );
