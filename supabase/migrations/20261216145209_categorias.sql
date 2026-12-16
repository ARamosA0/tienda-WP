-- Las categorías de cada tienda. El dueño las administra en su panel.
create table public.categorias (
  id bigint generated always as identity primary key,
  tienda_id bigint not null references public.tiendas (id) on delete cascade,
  nombre text not null
);

create index categorias_tienda_id_idx on public.categorias (tienda_id);

alter table public.categorias enable row level security;

grant select, insert (tienda_id, nombre) on public.categorias to authenticated;

create policy "dueño: ver las categorías de su tienda" on public.categorias
  for select to authenticated
  using (tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid())));

create policy "dueño: agregar categorías a su tienda" on public.categorias
  for insert to authenticated
  with check (tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid())));
