-- Meta puede repetir un aviso mientras la ruta todavía envía la respuesta del primero. Con 'enviada', la ruta
-- sabe si ya salió; si no, responde con error para que Meta reintente, por si el primer envío falla.
alter table public.respuestas_automaticas rename column respondida_en to intento_en;
alter table public.respuestas_automaticas add column enviada boolean not null default false;
-- Las de antes ya salieron: solo quedaba guardada una respuesta enviada o en camino.
update public.respuestas_automaticas set enviada = true;

grant select (enviada, intento_en), update (enviada, intento_en) on public.respuestas_automaticas to service_role;

-- Toma un carrito para responderlo. Devuelve 'responder', 'respondido' (ya salió) o 'respondiendo' (otro
-- intento lo está enviando). Un intento que se cortó sin terminar se retoma pasado un minuto: el envío a Meta
-- se corta antes (lib/meta.ts).
create function public.tomar_respuesta_automatica(mensaje text, en_tienda bigint)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into public.respuestas_automaticas (mensaje_id, tienda_id) values (mensaje, en_tienda)
    on conflict (mensaje_id) do nothing;
  if found then return 'responder'; end if;
  update public.respuestas_automaticas r set intento_en = now()
    where r.mensaje_id = mensaje and not r.enviada and r.intento_en < now() - interval '1 minute';
  if found then return 'responder'; end if;
  return case
    when (select r.enviada from public.respuestas_automaticas r where r.mensaje_id = mensaje) then 'respondido'
    else 'respondiendo'
  end;
end;
$$;

revoke execute on function public.tomar_respuesta_automatica from public, anon, authenticated;
grant execute on function public.tomar_respuesta_automatica to service_role;
