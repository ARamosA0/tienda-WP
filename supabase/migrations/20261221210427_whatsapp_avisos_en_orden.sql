-- Meta no garantiza el orden de los avisos, y reintenta los que respondieron con error. Con la hora del
-- último cambio de estado, un aviso más viejo no deshace uno más nuevo. La conexión es el primer cambio.
alter table public.conexiones_whatsapp rename column conectada_en to estado_en;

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
      estado = 'pendiente', sincronizadas = '{}', estado_en = now();
  -- Al conectar de nuevo, el token anterior ya no sirve.
  delete from vault.secrets s where s.id = token_anterior;
end;
$$;

-- Aplica un aviso de Meta sobre la cuenta de WhatsApp de una tienda (account_update). Solo lo llama el
-- servidor, con la clave secreta.
create function public.aviso_de_cuenta_whatsapp(cuenta text, evento text, aviso_en timestamptz)
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.conexiones_whatsapp c
  set estado_en = aviso_en,
    estado = case
      -- El dueño se desconectó desde su app WhatsApp Business.
      when evento = 'PARTNER_REMOVED' then 'desconectado'
      -- Un cambio de teléfono: Meta la desconecta y la reconecta sola en unos minutos. Una pendiente sigue
      -- pendiente, porque le falta terminar con Meta.
      when evento = 'ACCOUNT_OFFBOARDED' and c.estado = 'conectado' then 'desconectado'
      when evento = 'ACCOUNT_RECONNECTED' and c.estado = 'desconectado' then 'conectado'
      else c.estado
    end
  where c.waba_id = cuenta
    -- Meta da la hora en segundos: dos avisos del mismo segundo se aplican en el orden en que llegan.
    and c.estado_en <= aviso_en;
$$;

revoke execute on function public.aviso_de_cuenta_whatsapp from public, anon, authenticated;
grant execute on function public.aviso_de_cuenta_whatsapp to service_role;
