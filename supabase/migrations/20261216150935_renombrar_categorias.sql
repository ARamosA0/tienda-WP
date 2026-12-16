-- El dueño renombra las categorías de su tienda.
grant update (nombre) on public.categorias to authenticated;

create policy "dueño: renombrar las categorías de su tienda" on public.categorias
  for update to authenticated
  using (tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid())))
  with check (tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid())));
