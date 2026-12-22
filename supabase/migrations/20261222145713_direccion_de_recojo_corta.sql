-- La dirección de recojo va en el mensaje con el enlace al formulario de datos (confirmacionDeEnvio), y Meta no
-- acepta un texto de más de 1024 caracteres.
alter table public.envios
  add constraint envios_direccion_corta check (char_length(direccion) <= 300);
