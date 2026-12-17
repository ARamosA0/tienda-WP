-- El dueño pone, cambia o quita el descuento de sus categorías. La regla de acceso de update (la de
-- renombrar) solo deja cambiar las de su tienda.
grant update (descuento_porcentaje, descuento_centimos, descuento_desde, descuento_hasta)
  on public.categorias to authenticated;
