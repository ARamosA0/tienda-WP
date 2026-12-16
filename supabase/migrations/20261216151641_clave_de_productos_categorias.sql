-- tienda_id también en la clave primaria: la API solo reconoce la tabla como la unión de
-- productos y categorías si las dos claves foráneas son parte de ella. No cambia qué filas
-- caben: la tienda la fija el producto.
alter table public.productos_categorias
  drop constraint productos_categorias_pkey,
  add primary key (producto_id, categoria_id, tienda_id);
