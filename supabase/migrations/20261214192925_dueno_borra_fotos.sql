-- El dueño borra fotos solo de la carpeta de su tienda: <tienda_id>/<archivo>.
-- El almacenamiento pide poder ver el archivo para borrarlo, por eso van dos reglas.
create policy "dueño: ver las fotos de su tienda" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'fotos'
    and (storage.foldername(name))[1] = (
      select id::text from public.tiendas where dueno_id = (select auth.uid())
    )
  );

create policy "dueño: borrar fotos de su tienda" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'fotos'
    and (storage.foldername(name))[1] = (
      select id::text from public.tiendas where dueno_id = (select auth.uid())
    )
  );
