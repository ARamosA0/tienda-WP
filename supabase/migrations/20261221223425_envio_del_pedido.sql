-- El envío que eligió el cliente con un botón del chat, como estaba ofrecido en ese momento: si el dueño cambia
-- sus envíos, el pedido no cambia.
alter table public.pedidos
  add column envio_tipo text constraint pedidos_envio_tipo check (envio_tipo in ('delivery', 'recojo', 'agencia')),
  add column envio_centimos integer,
  add column envio_se_suma boolean,
  add column envio_direccion text,
  -- El id del mensaje con el toque: vale el primero, y un aviso repetido de ese mismo toque se responde.
  add column envio_mensaje_id text;

grant update (envio_tipo, envio_centimos, envio_se_suma, envio_direccion, envio_mensaje_id)
  on public.pedidos to service_role;

-- Anota el envío que eligió el cliente, si el pedido es de esa tienda y de ese cliente, sigue Reservado, no
-- tiene otro envío elegido, y la tienda ofrece ese tipo. Devuelve el envío anotado, o null.
create function public.elegir_envio(pedido bigint, en_tienda bigint, de_cliente text, tipo_elegido text, mensaje text)
returns json
language plpgsql
security invoker
set search_path = ''
as $$
declare
  elegido json;
begin
  update public.pedidos p
  set envio_tipo = e.tipo, envio_centimos = e.costo_centimos, envio_se_suma = e.se_suma,
    envio_direccion = e.direccion, envio_mensaje_id = mensaje
  from public.envios e
  where p.id = pedido and p.tienda_id = en_tienda and p.cliente_id = de_cliente and p.estado = 'reservado'
    and (p.envio_mensaje_id is null or p.envio_mensaje_id = mensaje)
    and e.tienda_id = p.tienda_id and e.tipo = tipo_elegido
  returning json_build_object(
    'tipo', p.envio_tipo, 'costo_centimos', p.envio_centimos, 'se_suma', p.envio_se_suma, 'direccion', p.envio_direccion
  ) into elegido;
  return elegido;
end;
$$;

revoke execute on function public.elegir_envio from public, anon, authenticated;
grant execute on function public.elegir_envio to service_role;

-- con_limite: la respuesta a un carrito cuenta para el límite de una cada 10 minutos por cliente. La
-- confirmación del envío no: sale una sola vez por pedido.
drop function public.tomar_respuesta_automatica(text, bigint, text);

create function public.tomar_respuesta_automatica(mensaje text, en_tienda bigint, de_cliente text, con_limite boolean default true)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- Dos mensajes del mismo cliente a la vez: uno espera al otro, y el segundo ve la respuesta del primero.
  perform pg_advisory_xact_lock(hashtextextended(en_tienda || ' ' || de_cliente, 0));
  if exists (select from public.respuestas_automaticas r where r.mensaje_id = mensaje) then
    update public.respuestas_automaticas r set intento_en = now()
      where r.mensaje_id = mensaje and not r.enviada and r.intento_en < now() - interval '1 minute';
    if found then return 'responder'; end if;
    return case
      when (select r.enviada from public.respuestas_automaticas r where r.mensaje_id = mensaje) then 'respondido'
      else 'respondiendo'
    end;
  end if;
  if con_limite and exists (
    select from public.respuestas_automaticas r
    where r.tienda_id = en_tienda and r.cliente = de_cliente and r.intento_en > now() - interval '10 minutes'
  ) then
    return 'limite';
  end if;
  -- Sin límite, no se anota el cliente: la confirmación no cuenta para el límite de los carritos.
  insert into public.respuestas_automaticas (mensaje_id, tienda_id, cliente)
    values (mensaje, en_tienda, case when con_limite then de_cliente end);
  return 'responder';
end;
$$;

revoke execute on function public.tomar_respuesta_automatica from public, anon, authenticated;
grant execute on function public.tomar_respuesta_automatica to service_role;
