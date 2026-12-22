-- crear_pedido devuelve el id del pedido, nuevo o el que ya tenía el mensaje: la respuesta al carrito lo lleva
-- en sus botones de envío.
drop function public.crear_pedido(bigint, text, text, text, text, jsonb);

create function public.crear_pedido(
  en_tienda bigint,
  mensaje text,
  nombre text,
  telefono text,
  cliente text,
  lineas jsonb
)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  pedido bigint;
begin
  -- Dos carritos de la misma tienda a la vez no toman el mismo número.
  perform pg_advisory_xact_lock(hashtextextended('pedidos ' || en_tienda, 0));
  select p.id into pedido from public.pedidos p where p.mensaje_id = mensaje;
  if found then return pedido; end if;
  insert into public.pedidos (tienda_id, numero, mensaje_id, cliente_nombre, cliente_telefono, cliente_id, total_centimos)
  values (
    en_tienda,
    coalesce((select max(p.numero) from public.pedidos p where p.tienda_id = en_tienda), 0) + 1,
    mensaje,
    nombre,
    telefono,
    cliente,
    (select sum((l ->> 'cantidad')::bigint * (l ->> 'precio_centimos')::bigint) from jsonb_array_elements(lineas) l)
  )
  returning id into pedido;
  insert into public.lineas_de_pedido (pedido_id, orden, producto_id, variante_id, nombre, cantidad, precio_centimos)
  select pedido, (x.posicion - 1)::integer, (x.l ->> 'producto_id')::bigint, (x.l ->> 'variante_id')::bigint,
    x.l ->> 'nombre', (x.l ->> 'cantidad')::integer, (x.l ->> 'precio_centimos')::integer
  from jsonb_array_elements(lineas) with ordinality as x(l, posicion);
  return pedido;
end;
$$;

revoke execute on function public.crear_pedido from public, anon, authenticated;
grant execute on function public.crear_pedido to service_role;
