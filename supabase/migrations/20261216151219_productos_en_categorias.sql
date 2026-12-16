-- Un producto puede estar en varias categorías de su tienda. tienda_id va en las dos claves:
-- así la base asegura que el producto y la categoría son de la misma tienda.
alter table public.productos add constraint productos_id_tienda_id_key unique (id, tienda_id);
alter table public.categorias add constraint categorias_id_tienda_id_key unique (id, tienda_id);

create table public.productos_categorias (
  producto_id bigint not null,
  categoria_id bigint not null,
  tienda_id bigint not null,
  primary key (producto_id, categoria_id),
  constraint productos_categorias_producto_de_la_tienda
    foreign key (producto_id, tienda_id) references public.productos (id, tienda_id) on delete cascade,
  constraint productos_categorias_categoria_de_la_tienda
    foreign key (categoria_id, tienda_id) references public.categorias (id, tienda_id) on delete cascade
);

create index productos_categorias_categoria_id_idx on public.productos_categorias (categoria_id, tienda_id);

alter table public.productos_categorias enable row level security;

grant select, insert (producto_id, categoria_id, tienda_id) on public.productos_categorias to authenticated;

create policy "dueño: ver las categorías de sus productos" on public.productos_categorias
  for select to authenticated
  using (tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid())));

create policy "dueño: poner sus productos en sus categorías" on public.productos_categorias
  for insert to authenticated
  with check (tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid())));

-- Igual que antes, y el producto queda en las categorías marcadas, en la misma transacción.
drop function public.agregar_producto(bigint, text, text, integer, text, jsonb);

create function public.agregar_producto(
  en_tienda bigint,
  nombre text,
  descripcion text,
  precio_centimos integer,
  foto text,
  variantes jsonb,
  categorias bigint[] default '{}'
)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  nuevo bigint;
begin
  insert into public.productos (tienda_id, nombre, descripcion, precio_centimos, foto)
    values (en_tienda, nombre, descripcion, precio_centimos, foto)
    returning id into nuevo;
  perform public.guardar_variantes(nuevo, variantes);
  insert into public.productos_categorias (producto_id, categoria_id, tienda_id)
    select nuevo, categoria, en_tienda from unnest(categorias) as categoria;
  return nuevo;
end;
$$;
