-- El enlace secreto de cada pedido: abre el formulario donde el cliente deja sus datos de envío. Al azar, para
-- que no se pueda adivinar el de otro pedido.
alter table public.pedidos
  add column enlace uuid not null default gen_random_uuid() constraint pedidos_enlace_key unique;

-- elegir_envio también devuelve el enlace, que va en la confirmación.
create or replace function public.elegir_envio(pedido bigint, en_tienda bigint, de_cliente text, tipo_elegido text, mensaje text)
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
    'tipo', p.envio_tipo, 'costo_centimos', p.envio_centimos, 'se_suma', p.envio_se_suma, 'direccion', p.envio_direccion, 'enlace', p.enlace
  ) into elegido;
  return elegido;
end;
$$;
