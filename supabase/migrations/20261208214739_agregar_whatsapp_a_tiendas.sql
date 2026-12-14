-- Número con código de país, por ejemplo +51987654321.
-- Las tiendas que ya existen quedan con '' hasta que se les ponga su número.
alter table public.tiendas add column whatsapp text not null default '';
alter table public.tiendas alter column whatsapp drop default;
