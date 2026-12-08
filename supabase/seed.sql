-- Datos de ejemplo para desarrollo y pruebas. Se puede ejecutar varias veces.
delete from public.tiendas where slug = 'tienda-demo';

with tienda as (
  insert into public.tiendas (slug) values ('tienda-demo') returning id
)
insert into public.productos (tienda_id, nombre, descripcion, precio_centimos, foto_url)
select tienda.id, v.nombre, v.descripcion, v.precio_centimos, v.foto_url
from tienda, (values
  ('Polo negro', 'Polo de algodón, talla única', 3500, '/demo/producto.svg'),
  ('Gorra', 'Gorra bordada', 2500, '/demo/producto.svg')
) as v (nombre, descripcion, precio_centimos, foto_url);
