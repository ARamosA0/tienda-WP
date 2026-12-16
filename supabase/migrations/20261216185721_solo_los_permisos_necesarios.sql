-- Supabase da todos los permisos sobre las tablas nuevas de public a anon y authenticated: los
-- permisos por columna de estas tablas no limitaban nada (un dueño podía mover una variante a otro
-- producto y dejar sus subvariantes sueltas). Se quitan todos y se dan solo los que usa la app,
-- como en tiendas y productos. anon no lee nada: el catálogo pasa por la función catalogo.
revoke all on public.variantes, public.categorias, public.productos_categorias from anon, authenticated;

grant select, delete on public.variantes to authenticated;
grant insert (producto_id, variante_id, nombre, precio_centimos, descripcion, orden) on public.variantes to authenticated;
grant update (nombre, precio_centimos, descripcion, orden) on public.variantes to authenticated;

grant select, delete on public.categorias to authenticated;
grant insert (tienda_id, nombre) on public.categorias to authenticated;
grant update (nombre) on public.categorias to authenticated;

grant select, delete on public.productos_categorias to authenticated;
grant insert (producto_id, categoria_id, tienda_id) on public.productos_categorias to authenticated;
