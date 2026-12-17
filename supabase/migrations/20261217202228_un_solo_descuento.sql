-- Un descuento es porcentaje o monto, no los dos. El diálogo nunca manda los dos: sin mensaje en la app.
alter table public.productos
  add constraint productos_un_solo_descuento check (num_nonnulls(descuento_porcentaje, descuento_centimos) <= 1);
alter table public.categorias
  add constraint categorias_un_solo_descuento check (num_nonnulls(descuento_porcentaje, descuento_centimos) <= 1);
