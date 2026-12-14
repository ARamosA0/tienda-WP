-- Del producto se guarda solo la ruta de su foto en el espacio de fotos
-- (<tienda_id>/<uuid>), no una dirección completa: con una dirección, un dueño
-- podía poner una foto de otro sitio y saltarse el formato y los 5 MB.
alter table public.productos rename column foto_url to foto;

update public.productos
  set foto = regexp_replace(foto, '^https?://[^/]+/storage/v1/object/public/fotos/', '');

-- '/demo/producto.svg' es el dibujo de los datos de ejemplo (seed.sql).
alter table public.productos
  add constraint productos_foto_en_su_carpeta
  check (foto ~ ('^' || tienda_id || '/[0-9a-f-]{36}$') or foto = '/demo/producto.svg');

-- Cada foto es de un solo producto. Si se guarda otra vez la misma, es el mismo
-- producto: la respuesta del primer intento no le llegó al dueño.
create unique index productos_foto_key on public.productos (foto)
  where foto <> '/demo/producto.svg';

-- Igual que antes, con foto en lugar de foto_url.
create or replace function public.catalogo(slug_tienda text)
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'whatsapp', t.whatsapp,
    'productos', coalesce(
      (
        select json_agg(
          json_build_object(
            'id', p.id,
            'nombre', p.nombre,
            'descripcion', p.descripcion,
            'precio_centimos', p.precio_centimos,
            'foto', p.foto
          )
          order by p.id
        )
        from public.productos p
        where p.tienda_id = t.id
      ),
      '[]'::json
    )
  )
  from public.tiendas t
  where t.slug = slug_tienda;
$$;
