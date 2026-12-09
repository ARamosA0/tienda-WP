-- Cada número de WhatsApp pertenece a una sola tienda. Las tiendas sin número
-- (null) no chocan entre sí.
alter table public.tiendas add constraint tiendas_whatsapp_key unique (whatsapp);
