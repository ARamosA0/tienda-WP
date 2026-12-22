-- El modo del chat va en su propia tabla. Al cambiar una tienda, Postgres revisa toda su fila, y una con el
-- número de antes de tiendas_whatsapp_formato no podría guardar su modo. Sin fila, la tienda está en automático.
create table public.modos_del_chat (
  tienda_id bigint primary key references public.tiendas (id) on delete cascade,
  modo text not null constraint modos_del_chat_modo check (modo in ('automatico', 'manual'))
);

alter table public.modos_del_chat enable row level security;

revoke all on public.modos_del_chat from anon, authenticated, service_role;
grant select, insert, delete on public.modos_del_chat to authenticated;
grant select on public.modos_del_chat to service_role;

create policy "dueño: ver el modo del chat de su tienda" on public.modos_del_chat
  for select to authenticated
  using (tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid())));

create policy "dueño: guardar el modo del chat de su tienda" on public.modos_del_chat
  for insert to authenticated
  with check (tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid())));

create policy "dueño: cambiar el modo del chat de su tienda" on public.modos_del_chat
  for delete to authenticated
  using (tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid())));

insert into public.modos_del_chat (tienda_id, modo)
  select id, modo_del_chat from public.tiendas where modo_del_chat = 'manual';

drop policy "dueño: cambiar su tienda" on public.tiendas;
alter table public.tiendas drop column modo_del_chat;

create function public.guardar_modo_del_chat(modo text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  tienda bigint := (select t.id from public.tiendas t where t.dueno_id = (select auth.uid()));
begin
  delete from public.modos_del_chat m where m.tienda_id = tienda;
  insert into public.modos_del_chat (tienda_id, modo) values (tienda, guardar_modo_del_chat.modo);
end;
$$;

revoke execute on function public.guardar_modo_del_chat from public, anon;
grant execute on function public.guardar_modo_del_chat to authenticated;

-- En manual, el formulario de un enlace que llegó antes no guarda nada.
create or replace function public.guardar_datos_del_cliente(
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
    and not exists (select from public.modos_del_chat m where m.tienda_id = p.tienda_id and m.modo = 'manual')
  returning json_build_object(
    'tienda_id', p.tienda_id, 'telefono', p.cliente_telefono, 'cliente', p.cliente_id, 'forma', p.forma_de_pago
  ) into guardado;
  return guardado;
end;
$$;

