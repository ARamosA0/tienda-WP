-- Fotos de los productos. Se leen sin sesión: el catálogo las muestra con su
-- dirección pública. El almacenamiento rechaza lo que no sea JPG, PNG o WebP
-- y los archivos de más de 5 MB (5 × 1024 × 1024 bytes).
-- Va en una migración, y no en config.jsonc, para que db push también lo cree
-- en la nube.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']);

-- Cada dueño sube fotos solo a la carpeta de su tienda: <tienda_id>/<archivo>.
-- Sin regla para cambiar ni borrar: subir una foto no puede reemplazar otra.
create policy "dueño: subir fotos a su tienda" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'fotos'
    and (storage.foldername(name))[1] = (
      select id::text from public.tiendas where dueno_id = (select auth.uid())
    )
  );
