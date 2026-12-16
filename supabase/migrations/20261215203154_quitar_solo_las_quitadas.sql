-- Al editar, solo se borran las variantes que el dueño quitó en el diálogo (quitadas), y no
-- las que faltan en la lista: otra pestaña pudo sumar alguna. Al agregar un producto no llega
-- quitadas, y se borran las que faltan: un intento anterior cuya respuesta no llegó pudo
-- guardar alguna que el dueño quitó antes de intentar de nuevo.
drop function public.guardar_variantes(bigint, jsonb);

create function public.guardar_variantes(en_producto bigint, variantes jsonb, quitadas bigint[] default null)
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
  delete from public.variantes where producto_id = en_producto and id = any (quitadas);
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
  if quitadas is null then
    delete from public.variantes where producto_id = en_producto and id <> all (quedan);
  end if;
end;
$$;
