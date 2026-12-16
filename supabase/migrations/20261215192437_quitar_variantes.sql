-- El dueño quita variantes de sus productos. Con la variante se van sus subvariantes.
grant delete on public.variantes to authenticated;

create policy "dueño: quitar las variantes de sus productos" on public.variantes
  for delete to authenticated
  using (
    producto_id in (
      select id from public.productos
      where tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid()))
    )
  );

-- Igual que antes, y quita las que ya no están en la lista.
-- variantes: [{ id?, nombre, precio_centimos, descripcion, subvariantes: [{ id?, nombre, ... }] }]
create or replace function public.guardar_variantes(en_producto bigint, variantes jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  variante record;
  guardada bigint;
  subvariantes bigint[];
  quedan bigint[] := '{}';
begin
  for variante in
    select value as datos, (ordinality - 1)::integer as posicion
    from jsonb_array_elements(variantes) with ordinality
  loop
    guardada := public.guardar_opcion(en_producto, null, variante.datos, variante.posicion);
    select array_agg(public.guardar_opcion(en_producto, guardada, sub.value, (sub.ordinality - 1)::integer))
      into subvariantes
      from jsonb_array_elements(variante.datos -> 'subvariantes') with ordinality as sub;
    quedan := quedan || guardada || coalesce(subvariantes, '{}');
  end loop;
  delete from public.variantes where producto_id = en_producto and id <> all (quedan);
end;
$$;
