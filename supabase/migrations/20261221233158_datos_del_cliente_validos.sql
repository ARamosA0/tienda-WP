-- Los datos del cliente, cuando los deja (datos_en): cada envío pide lo suyo.
alter table public.pedidos
  add constraint pedidos_datos_nombre check (
    datos_en is null or char_length(btrim(coalesce(datos_nombre, ''))) between 1 and 100
  ),
  -- El DNI tiene 8 números. El carnet de extranjería, de 8 a 12 letras o números: el formato oficial no está
  -- confirmado, y se deja amplio.
  add constraint pedidos_datos_documento check (
    datos_en is null or coalesce(
      (datos_documento_tipo = 'dni' and datos_documento ~ '^[0-9]{8}$')
        or (datos_documento_tipo = 'ce' and datos_documento ~ '^[A-Za-z0-9]{8,12}$'),
      false
    )
  ),
  add constraint pedidos_datos_direccion check (
    datos_en is null or envio_tipo is distinct from 'delivery'
      or char_length(btrim(coalesce(datos_direccion, ''))) between 1 and 300
  ),
  add constraint pedidos_datos_agencia check (
    datos_en is null or envio_tipo is distinct from 'agencia'
      or char_length(btrim(coalesce(datos_agencia, ''))) between 1 and 100
  ),
  add constraint pedidos_datos_ciudad check (
    datos_en is null or envio_tipo is distinct from 'agencia'
      or char_length(btrim(coalesce(datos_ciudad, ''))) between 1 and 100
  );
