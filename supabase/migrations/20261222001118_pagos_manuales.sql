-- Los datos para el pago manual de cada tienda (Yape, Plin o cuenta bancaria), como los escribe el dueño. Sin
-- fila, la tienda no ofrece pago manual. El chat se los manda al cliente que elige pagar así.
create table public.pagos_manuales (
  tienda_id bigint primary key references public.tiendas (id) on delete cascade,
  datos text not null constraint pagos_manuales_datos check (char_length(datos) between 1 and 500)
);

alter table public.pagos_manuales enable row level security;

revoke all on public.pagos_manuales from anon, authenticated, service_role;
grant select, insert, delete on public.pagos_manuales to authenticated;
-- El formulario de datos del cliente los manda por el chat.
grant select on public.pagos_manuales to service_role;

create policy "dueño: ver el pago manual de su tienda" on public.pagos_manuales
  for select to authenticated
  using (tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid())));

create policy "dueño: agregar el pago manual de su tienda" on public.pagos_manuales
  for insert to authenticated
  with check (tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid())));

create policy "dueño: quitar el pago manual de su tienda" on public.pagos_manuales
  for delete to authenticated
  using (tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid())));

-- Guarda los datos de pago manual de la tienda del dueño con sesión. Vacíos, deja de ofrecerlo.
create function public.guardar_pago_manual(datos text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  tienda bigint := (select t.id from public.tiendas t where t.dueno_id = (select auth.uid()));
begin
  delete from public.pagos_manuales p where p.tienda_id = tienda;
  if btrim(coalesce(datos, '')) <> '' then
    insert into public.pagos_manuales (tienda_id, datos) values (tienda, btrim(datos));
  end if;
end;
$$;

revoke execute on function public.guardar_pago_manual from public, anon;
grant execute on function public.guardar_pago_manual to authenticated;
