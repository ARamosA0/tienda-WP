-- Los pedidos de cada tienda. Se crean cuando el carrito llega al chat de WhatsApp: los crea el servidor, con
-- la clave secreta (crear_pedido). El dueño los ve y cambia su estado.
create table public.pedidos (
  id bigint generated always as identity primary key,
  tienda_id bigint not null references public.tiendas (id) on delete cascade,
  -- Por tienda, desde 1.
  numero integer not null,
  -- El id del mensaje de WhatsApp con el carrito: Meta puede mandar el mismo aviso más de una vez.
  mensaje_id text not null constraint pedidos_mensaje_id_key unique,
  -- El nombre del perfil de WhatsApp del cliente, su número sin "+" (no viene si usa nombre de usuario) y
  -- su id de usuario.
  cliente_nombre text not null,
  cliente_telefono text,
  cliente_id text not null,
  estado text not null default 'reservado'
    constraint pedidos_estado
    check (estado in ('reservado', 'falta_pago', 'pagado', 'por_enviar', 'enviado', 'entregado', 'cancelado')),
  -- bigint: la suma de varios precios no entra en un integer.
  total_centimos bigint not null,
  creado_en timestamptz not null default now(),
  constraint pedidos_numero_key unique (tienda_id, numero)
);

-- Lo que el cliente pidió, como se vio en el carrito al llegar. Si el dueño cambia o quita el producto, el
-- pedido no cambia.
create table public.lineas_de_pedido (
  id bigint generated always as identity primary key,
  pedido_id bigint not null references public.pedidos (id) on delete cascade,
  orden integer not null,
  producto_id bigint references public.productos (id) on delete set null,
  variante_id bigint references public.variantes (id) on delete set null,
  nombre text not null,
  cantidad integer not null constraint lineas_de_pedido_cantidad check (cantidad between 1 and 99999),
  -- Por unidad, ya con el descuento.
  precio_centimos integer not null
);
create index lineas_de_pedido_pedido on public.lineas_de_pedido (pedido_id);
-- Al quitar un producto o una variante, Postgres busca sus líneas para vaciar la referencia.
create index lineas_de_pedido_producto on public.lineas_de_pedido (producto_id);
create index lineas_de_pedido_variante on public.lineas_de_pedido (variante_id);

alter table public.pedidos enable row level security;
alter table public.lineas_de_pedido enable row level security;

revoke all on public.pedidos from anon, authenticated, service_role;
revoke all on public.lineas_de_pedido from anon, authenticated, service_role;

-- El dueño ve los pedidos de su tienda y solo cambia el estado.
grant select on public.pedidos to authenticated;
grant update (estado) on public.pedidos to authenticated;
grant select on public.lineas_de_pedido to authenticated;

create policy "dueño: ver los pedidos de su tienda" on public.pedidos
  for select to authenticated
  using (tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid())));

create policy "dueño: cambiar el estado de los pedidos de su tienda" on public.pedidos
  for update to authenticated
  using (tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid())))
  with check (tienda_id in (select id from public.tiendas where dueno_id = (select auth.uid())));

create policy "dueño: ver las líneas de los pedidos de su tienda" on public.lineas_de_pedido
  for select to authenticated
  using (
    pedido_id in (
      select p.id from public.pedidos p
      join public.tiendas t on t.id = p.tienda_id
      where t.dueno_id = (select auth.uid())
    )
  );

-- Para crear_pedido.
grant select (id, tienda_id, numero, mensaje_id), insert on public.pedidos to service_role;
grant insert on public.lineas_de_pedido to service_role;
-- Para la ruta de avisos: el catálogo de la tienda a la que llega el carrito.
grant select (slug) on public.tiendas to service_role;
grant execute on function public.catalogo(text) to service_role;

-- Crea el pedido de un carrito que llegó al chat, con sus líneas ya armadas con los precios del catálogo. Si ese
-- mensaje ya tiene pedido, no hace nada. lineas: [{producto_id, variante_id, nombre, cantidad, precio_centimos}].
create function public.crear_pedido(
  en_tienda bigint,
  mensaje text,
  nombre text,
  telefono text,
  cliente text,
  lineas jsonb
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  nuevo bigint;
begin
  -- Dos carritos de la misma tienda a la vez no toman el mismo número.
  perform pg_advisory_xact_lock(hashtextextended('pedidos ' || en_tienda, 0));
  if exists (select from public.pedidos p where p.mensaje_id = mensaje) then return; end if;
  insert into public.pedidos (tienda_id, numero, mensaje_id, cliente_nombre, cliente_telefono, cliente_id, total_centimos)
  values (
    en_tienda,
    coalesce((select max(p.numero) from public.pedidos p where p.tienda_id = en_tienda), 0) + 1,
    mensaje,
    nombre,
    telefono,
    cliente,
    (select sum((l ->> 'cantidad')::bigint * (l ->> 'precio_centimos')::bigint) from jsonb_array_elements(lineas) l)
  )
  returning id into nuevo;
  insert into public.lineas_de_pedido (pedido_id, orden, producto_id, variante_id, nombre, cantidad, precio_centimos)
  select nuevo, (x.posicion - 1)::integer, (x.l ->> 'producto_id')::bigint, (x.l ->> 'variante_id')::bigint,
    x.l ->> 'nombre', (x.l ->> 'cantidad')::integer, (x.l ->> 'precio_centimos')::integer
  from jsonb_array_elements(lineas) with ordinality as x(l, posicion);
end;
$$;

revoke execute on function public.crear_pedido from public, anon, authenticated;
grant execute on function public.crear_pedido to service_role;
