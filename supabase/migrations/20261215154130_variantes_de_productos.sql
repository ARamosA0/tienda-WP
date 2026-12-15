-- Opciones de un producto que el cliente elige al agregarlo al carrito: colores,
-- tamaños, sabores o lo que el dueño quiera. Todas tienen el precio del producto.
create table public.variantes (
  id bigint generated always as identity primary key,
  producto_id bigint not null references public.productos (id) on delete cascade,
  nombre text not null,
  -- En el orden en que las escribe el dueño.
  orden integer not null
);

create index variantes_producto_id_idx on public.variantes (producto_id);

alter table public.variantes enable row level security;

grant select, insert (producto_id, nombre, orden) on public.variantes to authenticated;

create policy "dueño: ver las variantes de sus productos" on public.variantes
  for select to authenticated
  using (
    producto_id in (
      select id from public.productos
      where tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid()))
    )
  );

create policy "dueño: agregar variantes a sus productos" on public.variantes
  for insert to authenticated
  with check (
    producto_id in (
      select id from public.productos
      where tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid()))
    )
  );
