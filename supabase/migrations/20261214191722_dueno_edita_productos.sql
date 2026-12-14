-- El dueño edita los productos de su tienda. Sin permiso sobre tienda_id ni
-- creado_en: un producto no se pasa a otra tienda ni cambia su fecha de subida.
grant update (nombre, descripcion, precio_centimos) on public.productos to authenticated;

create policy "dueño: editar sus productos" on public.productos
  for update to authenticated
  using (
    tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid()))
  )
  with check (
    tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid()))
  );
