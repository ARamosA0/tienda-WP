-- El nombre en minúsculas y sin tildes, para que "algodon" encuentre "Algodón".
-- La app le hace lo mismo al texto que se busca (tabla-productos.tsx).
alter table public.productos add column nombre_para_buscar text
  generated always as (
    -- NFD separa cada letra de su tilde, y después se quitan las tildes.
    regexp_replace(normalize(lower(nombre), NFD), '[̀-ͯ]', '', 'g')
  ) stored;
