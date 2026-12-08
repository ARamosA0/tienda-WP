-- El WhatsApp de la tienda va en formato internacional de Perú: +51 y 8 o 9
-- dígitos (9 en celulares, 8 en fijos). Así el link wa.me siempre apunta al
-- número correcto.
-- Una tienda sin número queda en null (no en '') y el catálogo no muestra el
-- botón de enviar el pedido.
alter table public.tiendas alter column whatsapp drop not null;

update public.tiendas set whatsapp = null where whatsapp = '';

alter table public.tiendas
  add constraint tiendas_whatsapp_formato check (whatsapp ~ '^\+51[0-9]{8,9}$');
