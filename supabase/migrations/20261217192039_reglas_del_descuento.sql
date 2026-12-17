-- Reglas del descuento de un producto. Los nombres los traduce la app a un mensaje (acciones.ts).
alter table public.productos
  add constraint productos_descuento_porcentaje_valido check (descuento_porcentaje between 1 and 99),
  add constraint productos_descuento_monto_positivo check (descuento_centimos > 0),
  add constraint productos_descuento_fechas_en_orden check (descuento_hasta >= descuento_desde);
