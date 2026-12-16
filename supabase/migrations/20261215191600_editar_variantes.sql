-- El dueño edita el nombre, el precio, la descripción y el orden de las variantes de sus productos.
grant update (nombre, precio_centimos, descripcion, orden) on public.variantes to authenticated;

create policy "dueño: editar las variantes de sus productos" on public.variantes
  for update to authenticated
  using (
    producto_id in (
      select id from public.productos
      where tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid()))
    )
  )
  with check (
    producto_id in (
      select id from public.productos
      where tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid()))
    )
  );

-- Guarda una variante o subvariante en su posición: la actualiza si trae id, o la agrega.
-- Devuelve su id. Con los permisos del dueño (security invoker): valen las reglas de acceso.
create function public.guardar_opcion(en_producto bigint, en_variante bigint, datos jsonb, posicion integer)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  guardada bigint;
begin
  if datos ? 'id' then
    update public.variantes
      set nombre = datos ->> 'nombre',
          precio_centimos = (datos ->> 'precio_centimos')::integer,
          descripcion = datos ->> 'descripcion',
          orden = posicion
      where id = (datos ->> 'id')::bigint and producto_id = en_producto
      returning id into guardada;
    -- Ya no existe, o es de otro producto: sus subvariantes quedarían sueltas.
    if guardada is null then
      raise exception 'La variante % no es de este producto.', datos ->> 'id';
    end if;
  else
    insert into public.variantes (producto_id, variante_id, nombre, precio_centimos, descripcion, orden)
      values (
        en_producto,
        en_variante,
        datos ->> 'nombre',
        (datos ->> 'precio_centimos')::integer,
        datos ->> 'descripcion',
        posicion
      )
      returning id into guardada;
  end if;
  return guardada;
end;
$$;

-- Guarda las variantes de un producto como quedaron en el editor, en una sola transacción.
-- variantes: [{ id?, nombre, precio_centimos, descripcion, subvariantes: [{ id?, nombre, ... }] }]
create function public.guardar_variantes(en_producto bigint, variantes jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  variante record;
  guardada bigint;
begin
  for variante in
    select value as datos, (ordinality - 1)::integer as posicion
    from jsonb_array_elements(variantes) with ordinality
  loop
    guardada := public.guardar_opcion(en_producto, null, variante.datos, variante.posicion);
    perform public.guardar_opcion(en_producto, guardada, sub.value, (sub.ordinality - 1)::integer)
      from jsonb_array_elements(variante.datos -> 'subvariantes') with ordinality as sub;
  end loop;
end;
$$;
