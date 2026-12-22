-- Las respuestas de antes no tienen cliente: no cuentan para el límite de una cada 10 minutos.
alter table public.respuestas_automaticas alter column cliente drop not null;
update public.respuestas_automaticas set cliente = null where cliente = '';
