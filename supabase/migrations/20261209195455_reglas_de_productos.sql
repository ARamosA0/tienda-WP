-- Reglas del producto, con nombre para que la app las traduzca a un mensaje.
-- La descripción puede quedar vacía ('').

-- El precio es mayor a 0. Reemplaza la restricción sin nombre (>= 0).
alter table public.productos drop constraint productos_precio_centimos_check;
alter table public.productos
  add constraint productos_precio_positivo check (precio_centimos > 0);

-- El nombre no puede quedar vacío ni tener solo espacios.
alter table public.productos
  add constraint productos_nombre_no_vacio check (btrim(nombre) <> '');
