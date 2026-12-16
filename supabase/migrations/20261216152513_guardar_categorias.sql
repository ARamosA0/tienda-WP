-- El dueño saca sus productos de sus categorías.
grant delete on public.productos_categorias to authenticated;

create policy "dueño: sacar sus productos de sus categorías" on public.productos_categorias
  for delete to authenticated
  using (tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid())));

-- Deja el producto exactamente en las categorías marcadas, en una sola transacción.
-- Con los permisos del dueño (security invoker): valen las reglas de acceso.
create function public.guardar_categorias(en_producto bigint, categorias bigint[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  delete from public.productos_categorias
    where producto_id = en_producto and categoria_id <> all (categorias);
  insert into public.productos_categorias (producto_id, categoria_id, tienda_id)
    select p.id, categoria, p.tienda_id
    from public.productos p, unnest(categorias) as categoria
    where p.id = en_producto
    on conflict do nothing;
end;
$$;
