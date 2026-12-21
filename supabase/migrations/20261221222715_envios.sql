-- Los tipos de envío que ofrece cada tienda, con su costo fijo y si se suma al pedido. Sin fila, la tienda no
-- ofrece ese tipo.
create table public.envios (
  tienda_id bigint not null references public.tiendas (id) on delete cascade,
  tipo text not null constraint envios_tipo check (tipo in ('delivery', 'recojo', 'agencia')),
  costo_centimos integer not null constraint envios_costo_valido check (costo_centimos >= 0),
  se_suma boolean not null,
  -- Donde se recoge: se le muestra al cliente que elige el recojo.
  direccion text,
  constraint envios_recojo_con_direccion check (tipo <> 'recojo' or btrim(coalesce(direccion, '')) <> ''),
  primary key (tienda_id, tipo)
);

alter table public.envios enable row level security;

revoke all on public.envios from anon, authenticated, service_role;
grant select, insert, delete on public.envios to authenticated;
-- La ruta de avisos arma los botones del chat.
grant select on public.envios to service_role;

create policy "dueño: ver los envíos de su tienda" on public.envios
  for select to authenticated
  using (tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid())));

create policy "dueño: agregar envíos a su tienda" on public.envios
  for insert to authenticated
  with check (tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid())));

create policy "dueño: quitar envíos de su tienda" on public.envios
  for delete to authenticated
  using (tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid())));

-- Guarda todos los envíos de la tienda del dueño con sesión, juntos: los que no vienen dejan de ofrecerse.
-- envios: [{tipo, costo_centimos, se_suma, direccion}].
create function public.guardar_envios(envios jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  tienda bigint := (select t.id from public.tiendas t where t.dueno_id = (select auth.uid()));
begin
  delete from public.envios e where e.tienda_id = tienda;
  insert into public.envios (tienda_id, tipo, costo_centimos, se_suma, direccion)
  select tienda, x.tipo, x.costo_centimos, x.se_suma,
    case when x.tipo = 'recojo' then nullif(btrim(x.direccion), '') end
  from jsonb_to_recordset(envios) as x(tipo text, costo_centimos integer, se_suma boolean, direccion text);
end;
$$;

revoke execute on function public.guardar_envios from public, anon;
grant execute on function public.guardar_envios to authenticated;
