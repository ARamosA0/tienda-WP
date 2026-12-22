-- Los datos de envío que deja el cliente en el formulario del enlace de su pedido. datos_en: cuándo los dejó.
alter table public.pedidos
  add column datos_nombre text,
  add column datos_documento_tipo text,
  add column datos_documento text,
  add column datos_direccion text,
  add column datos_agencia text,
  add column datos_ciudad text,
  add column datos_en timestamptz;

grant update (estado, datos_nombre, datos_documento_tipo, datos_documento, datos_direccion, datos_agencia, datos_ciudad, datos_en)
  on public.pedidos to service_role;

-- Guarda los datos del cliente y pasa el pedido a Falta pago. Solo una vez, mientras el pedido sigue Reservado
-- y con su envío elegido. Cada envío pide lo suyo: la dirección el delivery, la agencia y la ciudad la agencia.
-- Devuelve a quién confirmarle por el chat, o null si no se guardó.
create function public.guardar_datos_del_cliente(
  enlace_del_pedido uuid,
  nombre text,
  documento_tipo text,
  documento text,
  direccion text,
  agencia text,
  ciudad text
)
returns json
language plpgsql
security invoker
set search_path = ''
as $$
declare
  guardado json;
begin
  update public.pedidos p
  set datos_nombre = btrim(nombre), datos_documento_tipo = documento_tipo, datos_documento = upper(btrim(documento)),
    datos_direccion = case when p.envio_tipo = 'delivery' then btrim(direccion) end,
    datos_agencia = case when p.envio_tipo = 'agencia' then btrim(agencia) end,
    datos_ciudad = case when p.envio_tipo = 'agencia' then btrim(ciudad) end,
    datos_en = now(), estado = 'falta_pago'
  where p.enlace = enlace_del_pedido and p.estado = 'reservado' and p.envio_tipo is not null and p.datos_en is null
  returning json_build_object('tienda_id', p.tienda_id, 'telefono', p.cliente_telefono, 'cliente', p.cliente_id)
    into guardado;
  return guardado;
end;
$$;

revoke execute on function public.guardar_datos_del_cliente from public, anon, authenticated;
grant execute on function public.guardar_datos_del_cliente to service_role;
