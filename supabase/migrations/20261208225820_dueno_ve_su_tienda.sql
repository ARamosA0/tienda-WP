-- El dueño ve su propia tienda en el panel. Las demás siguen sin poder leerse
-- (el catálogo público va por catalogo(slug)).
grant select (slug, whatsapp, dueno_id) on public.tiendas to authenticated;

create policy "dueño: ver su tienda" on public.tiendas
  for select to authenticated
  using ((select auth.uid()) = dueno_id);
