-- El número de WhatsApp de cada tienda conectado a la plataforma de Meta, con coexistencia: el dueño
-- sigue usando su app WhatsApp Business. Lo guarda el servidor al terminar el registro de Meta.
create table public.conexiones_whatsapp (
  tienda_id bigint primary key references public.tiendas (id) on delete cascade,
  -- Ids de Meta: la cuenta de WhatsApp Business (WABA) y su número. Los avisos de Meta llegan por cuenta.
  waba_id text not null constraint conexiones_whatsapp_waba_id_key unique,
  numero_id text not null,
  -- El token de la tienda está en Vault. Ningún dueño puede leerlo, ni el suyo.
  token_id uuid not null,
  estado text not null default 'conectado'
    constraint conexiones_whatsapp_estado check (estado in ('conectado', 'desconectado')),
  conectada_en timestamptz not null default now()
);

alter table public.conexiones_whatsapp enable row level security;

revoke all on public.conexiones_whatsapp from anon, authenticated;
grant select (tienda_id, estado) on public.conexiones_whatsapp to authenticated;

create policy "dueño: ver la conexión de su tienda" on public.conexiones_whatsapp
  for select to authenticated
  using (tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid())));

-- Guarda la conexión de una tienda, con su token en Vault, y la tienda pasa a usar el número conectado.
-- Solo la llama el servidor, con la clave secreta: la cuenta de Meta y el token nunca vienen de un dueño.
create function public.conectar_whatsapp(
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
  token_anterior uuid := (select c.token_id from public.conexiones_whatsapp c where c.tienda_id = en_tienda);
begin
  update public.tiendas t set whatsapp = conectar_whatsapp.whatsapp where t.id = en_tienda;
  insert into public.conexiones_whatsapp (tienda_id, waba_id, numero_id, token_id)
  values (en_tienda, conectar_whatsapp.waba_id, conectar_whatsapp.numero_id, vault.create_secret(conectar_whatsapp.token))
  on conflict (tienda_id) do update
    set waba_id = excluded.waba_id, numero_id = excluded.numero_id, token_id = excluded.token_id,
      estado = 'conectado', conectada_en = now();
  -- Al conectar de nuevo, el token anterior ya no sirve.
  delete from vault.secrets s where s.id = token_anterior;
end;
$$;

revoke execute on function public.conectar_whatsapp from public, anon, authenticated;
grant execute on function public.conectar_whatsapp to service_role;
