-- Los nombres se revisan al terminar de guardar y no fila por fila: así el dueño puede
-- quitar una variante y usar su nombre en otra, o intercambiar dos nombres, en un guardado.
-- Un índice único no se puede revisar al final; una restricción de exclusión sí.
drop index public.variantes_nombre_unico;

alter table public.variantes
  add constraint variantes_nombre_unico
  exclude using btree (producto_id with =, (coalesce(variante_id, 0)) with =, (lower(btrim(nombre))) with =)
  deferrable initially deferred;
