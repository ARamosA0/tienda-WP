-- Los celulares tienen 9 dígitos y empiezan con 9. Los fijos, con el código de
-- su ciudad, tienen 8 y no empiezan con 9. La regla anterior aceptaba un celular
-- con un dígito menos, y sus pedidos iban a un número que no existe.
alter table public.tiendas drop constraint tiendas_whatsapp_formato;

-- not valid: no revisa las tiendas que ya existen, porque un número mal escrito
-- solo lo puede corregir su dueño. Sí revisa toda tienda nueva o modificada.
alter table public.tiendas
  add constraint tiendas_whatsapp_formato
  check (whatsapp ~ '^\+51(9[0-9]{8}|[1-8][0-9]{7})$') not valid;
