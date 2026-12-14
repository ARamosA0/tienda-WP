-- Cada tienda es de una cuenta, y cada cuenta tiene una sola tienda (unique).
-- Las tiendas de ejemplo no tienen dueño (null). Al borrar la cuenta se borra
-- su tienda.
-- El dueño se toma de la sesión (default auth.uid()): la app no lo envía y no
-- puede elegir otro.
alter table public.tiendas
  add column dueno_id uuid unique default auth.uid() references auth.users (id) on delete cascade;

-- El dueño crea su tienda con su sesión. Leer tiendas sigue siendo solo con
-- catalogo(slug).
grant insert (slug, whatsapp) on public.tiendas to authenticated;

create policy "dueño: crear su tienda" on public.tiendas
  for insert to authenticated
  with check ((select auth.uid()) = dueno_id);
