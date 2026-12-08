create table public.tiendas (
  id bigint generated always as identity primary key,
  slug text not null unique
);

create table public.productos (
  id bigint generated always as identity primary key,
  tienda_id bigint not null references public.tiendas (id) on delete cascade,
  nombre text not null,
  descripcion text not null,
  precio_centimos integer not null check (precio_centimos >= 0),
  foto_url text not null
);

create index productos_tienda_id_idx on public.productos (tienda_id);

-- El catálogo es público: cualquiera puede leer tiendas y productos.
alter table public.tiendas enable row level security;
alter table public.productos enable row level security;

grant select on public.tiendas, public.productos to anon, authenticated;

create policy "catálogo público: leer tiendas" on public.tiendas
  for select to anon, authenticated using (true);

create policy "catálogo público: leer productos" on public.productos
  for select to anon, authenticated using (true);
