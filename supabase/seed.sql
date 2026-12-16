-- Datos de ejemplo para desarrollo y pruebas. Se puede ejecutar varias veces.
-- Las tiendas de ejemplo no tienen dueño. Si un dueño ya usa uno de esos links, su
-- tienda no se borra, y la carga se detiene con un error.
delete from public.tiendas
  where slug in ('tienda-demo', 'otra-tienda', 'tienda-sin-whatsapp') and dueno_id is null;

with tienda as (
  insert into public.tiendas (slug, whatsapp) values ('tienda-demo', '+51987654321') returning id
)
insert into public.productos (tienda_id, nombre, descripcion, precio_centimos, foto)
select tienda.id, v.nombre, v.descripcion, v.precio_centimos, v.foto
from tienda, (values
  ('Polo negro', 'Polo de algodón, talla única', 3500, '/demo/producto.svg'),
  ('Gorra', 'Gorra bordada', 2500, '/demo/producto.svg')
) as v (nombre, descripcion, precio_centimos, foto);

with tienda as (
  insert into public.tiendas (slug, whatsapp) values ('otra-tienda', '+51912345678') returning id
)
insert into public.productos (tienda_id, nombre, descripcion, precio_centimos, foto)
select tienda.id, 'Taza', 'Taza de cerámica', 1800, '/demo/producto.svg'
from tienda;

with tienda as (
  insert into public.tiendas (slug, whatsapp) values ('tienda-sin-whatsapp', null) returning id
)
insert into public.productos (tienda_id, nombre, descripcion, precio_centimos, foto)
select tienda.id, 'Llavero', 'Llavero de metal', 900, '/demo/producto.svg'
from tienda;
