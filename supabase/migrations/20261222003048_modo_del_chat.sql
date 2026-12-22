-- Cómo sigue el chat después del primer mensaje, en todas las conversaciones de la tienda: automático, o manual
-- (el dueño contesta desde su app de WhatsApp Business y la plataforma solo registra el pedido).
alter table public.tiendas
  add column modo_del_chat text not null default 'automatico'
    constraint tiendas_modo_del_chat check (modo_del_chat in ('automatico', 'manual'));

grant select (modo_del_chat) on public.tiendas to authenticated, service_role;
-- El dueño solo cambia esta columna de su tienda.
grant update (modo_del_chat) on public.tiendas to authenticated;

create policy "dueño: cambiar su tienda" on public.tiendas
  for update to authenticated
  using (dueno_id = (select auth.uid()))
  with check (dueno_id = (select auth.uid()));
