-- El dueño cambia la foto de sus productos. La regla productos_foto_en_su_carpeta
-- sigue valiendo: la foto nueva tiene que estar en la carpeta de su tienda.
grant update (foto) on public.productos to authenticated;
