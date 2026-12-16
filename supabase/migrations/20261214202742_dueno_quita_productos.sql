-- El dueño quita productos solo de su tienda. Quitar los borra: no se pueden recuperar.
grant delete on public.productos to authenticated;

create policy "dueño: quitar sus productos" on public.productos
  for delete to authenticated
  using (
    tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid()))
  );
