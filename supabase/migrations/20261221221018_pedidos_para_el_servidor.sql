-- El servidor lee los pedidos completos: el chat sigue cada pedido después de crearlo (envío, datos y pago).
grant select on public.pedidos, public.lineas_de_pedido to service_role;
