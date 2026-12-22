-- Al crear una tienda, el número se escribe sin comprobarlo: otra tienda puede haber escrito el de un negocio
-- ajeno. Al conectar, Meta comprueba que el número es de quien lo conecta, y Meta deja cada número en una sola
-- cuenta: el número pasa a esa tienda. La otra queda sin número, y su conexión, si tenía, desconectada.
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
  -- Primero se bloquea la tienda: dos conexiones a la vez no dejan un token suelto.
  perform from public.tiendas t where t.id = en_tienda for update;
  update public.conexiones_whatsapp c set estado = 'desconectado', estado_en = now()
    where c.tienda_id in (
      select t.id from public.tiendas t where t.whatsapp = conectar_whatsapp.whatsapp and t.id <> en_tienda
    );
  update public.tiendas t set whatsapp = null where t.whatsapp = conectar_whatsapp.whatsapp and t.id <> en_tienda;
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

-- Para buscar la otra tienda con el número. En local ya lo tiene por defecto.
grant select (whatsapp) on public.tiendas to service_role;
