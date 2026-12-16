-- Igual que antes, pero la variante que se encuentra por su nombre (un reintento) también
-- guarda el nombre: el dueño pudo corregir mayúsculas o espacios antes de intentar de nuevo.
create or replace function public.guardar_opcion(en_producto bigint, en_variante bigint, datos jsonb, posicion integer)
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
      raise exception 'La variante % no cumple "variantes_ya_no_existe".', datos ->> 'id';
    end if;
  else
    update public.variantes
      set nombre = datos ->> 'nombre',
          precio_centimos = (datos ->> 'precio_centimos')::integer,
          descripcion = datos ->> 'descripcion',
          orden = posicion
      where producto_id = en_producto
        and variante_id is not distinct from en_variante
        and lower(btrim(nombre)) = lower(btrim(datos ->> 'nombre'))
      returning id into guardada;
  end if;
  if guardada is null then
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
