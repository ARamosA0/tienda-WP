-- La cuenta de Mercado Pago que conecta el dueño, con su token en Vault: el dinero de cada venta le llega
-- directo a esa cuenta.
create table public.cuentas_mercado_pago (
  tienda_id bigint primary key references public.tiendas (id) on delete cascade,
  token_id uuid not null,
  conectada_en timestamptz not null default now()
);

alter table public.cuentas_mercado_pago enable row level security;
revoke all on public.cuentas_mercado_pago from anon, authenticated, service_role;

-- El dueño solo ve que su tienda está conectada.
grant select (tienda_id, conectada_en) on public.cuentas_mercado_pago to authenticated;
create policy "dueño: ver la cuenta de Mercado Pago de su tienda" on public.cuentas_mercado_pago
  for select to authenticated
  using (tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid())));

grant select, insert, update on public.cuentas_mercado_pago to service_role;

-- Guarda la cuenta de una tienda. Al conectar otra, el token anterior ya no sirve y se borra de Vault.
create function public.conectar_mercado_pago(en_tienda bigint, token text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  token_anterior uuid;
begin
  -- Dos conexiones a la vez de la misma tienda no dejan un token suelto en Vault.
  perform pg_advisory_xact_lock(hashtextextended('mercado pago ' || en_tienda, 0));
  token_anterior := (select c.token_id from public.cuentas_mercado_pago c where c.tienda_id = en_tienda);
  insert into public.cuentas_mercado_pago (tienda_id, token_id)
  values (en_tienda, vault.create_secret(token))
  on conflict (tienda_id) do update set token_id = excluded.token_id, conectada_en = now();
  delete from vault.secrets s where s.id = token_anterior;
end;
$$;

revoke execute on function public.conectar_mercado_pago from public, anon, authenticated;
grant execute on function public.conectar_mercado_pago to service_role;

-- El token de una tienda, para el servidor. Solo con la clave secreta.
create function public.token_de_mercado_pago(en_tienda bigint)
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select s.decrypted_secret from vault.decrypted_secrets s
  join public.cuentas_mercado_pago c on c.token_id = s.id
  where c.tienda_id = en_tienda
$$;

revoke execute on function public.token_de_mercado_pago from public, anon, authenticated;
grant execute on function public.token_de_mercado_pago to service_role;

-- Al borrar la cuenta, también al borrar su tienda o la cuenta del dueño, su token no queda en Vault. Corre
-- como su dueño, como borrar_token_de_whatsapp: al borrar la cuenta del dueño, quien borra es Supabase Auth,
-- que no entra a Vault. Es solo de trigger, y nadie la puede llamar desde la API.
create function public.borrar_token_de_mercado_pago()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from vault.secrets s where s.id = old.token_id;
  return null;
end;
$$;

revoke execute on function public.borrar_token_de_mercado_pago from public, anon, authenticated;

create trigger borrar_token after delete on public.cuentas_mercado_pago
  for each row execute function public.borrar_token_de_mercado_pago();
