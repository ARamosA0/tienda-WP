-- Un trigger AFTER corre al final del borrado que lo disparó, con el rol de quien borra. Al borrar la cuenta
-- del dueño es el de Supabase Auth, que no entra a Vault, y el borrado fallaba. Corre como su dueño: es solo
-- de trigger, y nadie la puede llamar desde la API.
alter function public.borrar_token_de_whatsapp() security definer;
