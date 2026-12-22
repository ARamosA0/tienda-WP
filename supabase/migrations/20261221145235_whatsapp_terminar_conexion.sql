-- La conexión se guarda antes de suscribir los avisos y pedir las sincronizaciones: así la base rechaza un
-- número de otra tienda o de otro país antes de que Meta mande sus contactos y chats. Queda 'pendiente'
-- hasta que Meta hace todo. Meta acepta cada sincronización una sola vez: se anota cada una que aceptó.
alter table public.conexiones_whatsapp
  drop constraint conexiones_whatsapp_estado,
  add constraint conexiones_whatsapp_estado check (estado in ('pendiente', 'conectado', 'desconectado')),
  alter column estado set default 'pendiente',
  add column sincronizadas text[] not null default '{}';

-- Desde octubre de 2026, Supabase ya no da permisos por defecto en las tablas nuevas, tampoco a
-- service_role (la clave secreta). Se quitan también en local, para que las pruebas usen solo estos.
revoke all on public.conexiones_whatsapp from service_role;
grant select, insert, update on public.conexiones_whatsapp to service_role;
-- Para conectar_whatsapp, que cambia el número de la tienda. En local ya los tiene por defecto.
grant select (id), update (whatsapp) on public.tiendas to service_role;

create or replace function public.conectar_whatsapp(
  en_tienda bigint,
  waba_id text,
  numero_id text,
  whatsapp text,
  token text
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  token_anterior uuid;
begin
  -- Primero la tienda: bloquea su fila, y dos conexiones a la vez no dejan un token suelto.
  update public.tiendas t set whatsapp = conectar_whatsapp.whatsapp where t.id = en_tienda;
  token_anterior := (select c.token_id from public.conexiones_whatsapp c where c.tienda_id = en_tienda);
  insert into public.conexiones_whatsapp (tienda_id, waba_id, numero_id, token_id)
  values (en_tienda, conectar_whatsapp.waba_id, conectar_whatsapp.numero_id, vault.create_secret(conectar_whatsapp.token))
  on conflict (tienda_id) do update
    set waba_id = excluded.waba_id, numero_id = excluded.numero_id, token_id = excluded.token_id,
      estado = 'pendiente', sincronizadas = '{}', conectada_en = now();
  -- Al conectar de nuevo, el token anterior ya no sirve.
  delete from vault.secrets s where s.id = token_anterior;
end;
$$;

-- El token de una tienda, para el servidor. Solo con la clave secreta.
create function public.token_de_whatsapp(en_tienda bigint)
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select s.decrypted_secret from vault.decrypted_secrets s
  join public.conexiones_whatsapp c on c.token_id = s.id
  where c.tienda_id = en_tienda
$$;

revoke execute on function public.token_de_whatsapp from public, anon, authenticated;
grant execute on function public.token_de_whatsapp to service_role;

-- Al borrar una conexión, también al borrar su tienda o la cuenta del dueño, su token no queda en Vault.
create function public.borrar_token_de_whatsapp()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  delete from vault.secrets s where s.id = old.token_id;
  return null;
end;
$$;

revoke execute on function public.borrar_token_de_whatsapp from public, anon, authenticated;

create trigger borrar_token after delete on public.conexiones_whatsapp
  for each row execute function public.borrar_token_de_whatsapp();
