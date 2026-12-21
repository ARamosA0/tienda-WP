-- Una respuesta automática por cliente cada 10 minutos en cada tienda. Cualquiera puede mandar muchos textos
-- que empiezan como el carrito, y Meta le cobra al dueño las respuestas desde la 1,001 del mes.
alter table public.respuestas_automaticas add column cliente text not null default '';
alter table public.respuestas_automaticas alter column cliente drop default;
create index respuestas_automaticas_cliente on public.respuestas_automaticas (tienda_id, cliente, intento_en);

grant select (tienda_id, cliente) on public.respuestas_automaticas to service_role;

drop function public.tomar_respuesta_automatica(text, bigint);

-- Toma un carrito para responderlo. Devuelve 'responder', 'respondido' (ya salió), 'respondiendo' (otro
-- intento lo está enviando) o 'limite' (ese cliente ya recibió una hace menos de 10 minutos). Un intento que se
-- cortó sin terminar se retoma pasado un minuto: el envío a Meta se corta antes (lib/meta.ts).
create function public.tomar_respuesta_automatica(mensaje text, en_tienda bigint, de_cliente text)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
begin
  -- Dos carritos del mismo cliente a la vez: uno espera al otro, y el segundo ve la respuesta del primero.
  perform pg_advisory_xact_lock(hashtextextended(en_tienda || ' ' || de_cliente, 0));
  if exists (select from public.respuestas_automaticas r where r.mensaje_id = mensaje) then
    update public.respuestas_automaticas r set intento_en = now()
      where r.mensaje_id = mensaje and not r.enviada and r.intento_en < now() - interval '1 minute';
    if found then return 'responder'; end if;
    return case
      when (select r.enviada from public.respuestas_automaticas r where r.mensaje_id = mensaje) then 'respondido'
      else 'respondiendo'
    end;
  end if;
  if exists (
    select from public.respuestas_automaticas r
    where r.tienda_id = en_tienda and r.cliente = de_cliente and r.intento_en > now() - interval '10 minutes'
  ) then
    return 'limite';
  end if;
  insert into public.respuestas_automaticas (mensaje_id, tienda_id, cliente) values (mensaje, en_tienda, de_cliente);
  return 'responder';
end;
$$;

revoke execute on function public.tomar_respuesta_automatica from public, anon, authenticated;
grant execute on function public.tomar_respuesta_automatica to service_role;
