-- El id del pago de Mercado Pago que pasó el pedido a Pagado: el dueño lo busca con él en su cuenta. Lo guarda
-- el servidor, después de leer el pago en Mercado Pago.
alter table public.pedidos add column pago_id text;

grant update (pago_id) on public.pedidos to service_role;
