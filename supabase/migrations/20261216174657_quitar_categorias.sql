-- El dueño quita las categorías de su tienda. Sus productos siguen, sin esa categoría:
-- se borran solo las uniones (productos_categorias, on delete cascade).
grant delete on public.categorias to authenticated;

create policy "dueño: quitar las categorías de su tienda" on public.categorias
  for delete to authenticated
  using (tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid())));
