-- Los comprobantes que manda el cliente por el chat para un pedido con pago manual: una foto o un PDF. El
-- dueño los revisa y marca el pedido como pagado. mensaje_id: el del mensaje con el archivo, que Meta puede
-- avisar más de una vez.
create table public.comprobantes (
  mensaje_id text primary key,
  pedido_id bigint not null references public.pedidos (id) on delete cascade,
  -- En el espacio comprobantes: <tienda>/<archivo>.
  ruta text not null,
  recibido_en timestamptz not null default now()
);

create index comprobantes_pedido_id_idx on public.comprobantes (pedido_id);

alter table public.comprobantes enable row level security;

revoke all on public.comprobantes from anon, authenticated, service_role;
grant select on public.comprobantes to authenticated;
grant select, insert on public.comprobantes to service_role;

create policy "dueño: ver los comprobantes de su tienda" on public.comprobantes
  for select to authenticated
  using (pedido_id in (
    select p.id from public.pedidos p join public.tiendas t on t.id = p.tienda_id where t.dueno_id = (select auth.uid())
  ));

-- Privado: el dueño los abre con un enlace firmado. Fotos JPG, PNG o WebP, o PDF, de hasta 10 MB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comprobantes', 'comprobantes', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

-- Los sube el servidor. Cada dueño solo lee la carpeta de su tienda.
create policy "dueño: ver los comprobantes de su tienda" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'comprobantes'
    and (storage.foldername(name))[1] = (select id::text from public.tiendas where dueno_id = (select auth.uid()))
  );
