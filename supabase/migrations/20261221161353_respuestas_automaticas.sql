-- Los carritos que la plataforma ya respondió. Meta puede mandar el mismo aviso más de una vez: así se
-- responde una sola. Solo la usa el servidor, con la clave secreta.
create table public.respuestas_automaticas (
  -- El id del mensaje del cliente en WhatsApp (wamid).
  mensaje_id text primary key,
  tienda_id bigint not null references public.tiendas (id) on delete cascade,
  respondida_en timestamptz not null default now()
);

alter table public.respuestas_automaticas enable row level security;

-- Sin reglas de acceso: ningún dueño la ve. Supabase ya no da permisos por defecto en las tablas nuevas, y
-- en local se quitan también a service_role, para que las pruebas usen solo estos. delete y select del id:
-- si Meta falla al enviar la respuesta, se borra, para responder cuando Meta reintente el aviso.
revoke all on public.respuestas_automaticas from anon, authenticated, service_role;
grant insert, delete, select (mensaje_id) on public.respuestas_automaticas to service_role;
