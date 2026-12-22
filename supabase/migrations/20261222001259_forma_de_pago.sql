-- La forma de pago del pedido, que se decide cuando el cliente deja sus datos: la que ofrece la tienda, o la que
-- elige el cliente si ofrece las dos. Sin ninguna, el dueño coordina el pago por el chat.
alter table public.pedidos
  add column forma_de_pago text constraint pedidos_forma_de_pago check (forma_de_pago in ('mercado_pago', 'manual'));

grant update (forma_de_pago) on public.pedidos to service_role;

drop function public.guardar_datos_del_cliente(uuid, text, text, text, text, text, text);

-- forma_de_pago: la que elige el cliente, si la tienda ofrece las dos. Devuelve también la forma del pedido.
create function public.guardar_datos_del_cliente(
  enlace_del_pedido uuid,
  nombre text,
  documento_tipo text,
  documento text,
  direccion text,
  agencia text,
  ciudad text,
  forma_de_pago text default null
)
returns json
language plpgsql
security invoker
set search_path = ''
as $$
declare
  tienda bigint := (select p.tienda_id from public.pedidos p where p.enlace = enlace_del_pedido);
  con_mercado_pago boolean := exists (select from public.cuentas_mercado_pago c where c.tienda_id = tienda);
  con_pago_manual boolean := exists (select from public.pagos_manuales m where m.tienda_id = tienda);
  guardado json;
begin
  update public.pedidos p
  set datos_nombre = btrim(nombre), datos_documento_tipo = documento_tipo, datos_documento = upper(btrim(documento)),
    datos_direccion = case when p.envio_tipo = 'delivery' then btrim(direccion) end,
    datos_agencia = case when p.envio_tipo = 'agencia' then btrim(agencia) end,
    datos_ciudad = case when p.envio_tipo = 'agencia' then btrim(ciudad) end,
    forma_de_pago = case
      when con_mercado_pago and con_pago_manual then
        case when guardar_datos_del_cliente.forma_de_pago = 'manual' then 'manual' else 'mercado_pago' end
      when con_mercado_pago then 'mercado_pago'
      when con_pago_manual then 'manual'
    end,
    datos_en = now(), estado = 'falta_pago'
  where p.enlace = enlace_del_pedido and p.estado = 'reservado' and p.envio_tipo is not null and p.datos_en is null
  returning json_build_object(
    'tienda_id', p.tienda_id, 'telefono', p.cliente_telefono, 'cliente', p.cliente_id, 'forma', p.forma_de_pago
  ) into guardado;
  return guardado;
end;
$$;

revoke execute on function public.guardar_datos_del_cliente from public, anon, authenticated;
grant execute on function public.guardar_datos_del_cliente to service_role;
