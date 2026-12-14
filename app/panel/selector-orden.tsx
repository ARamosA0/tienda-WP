"use client";

// Selector de orden de la tabla: al elegir una opción envía el formulario donde está.
export function SelectorOrden({
  opciones,
  elegido,
}: {
  opciones: { valor: string; texto: string }[];
  elegido: string;
}) {
  return (
    <select
      name="orden"
      defaultValue={elegido}
      aria-label="Ordenar por"
      onChange={(evento) => evento.currentTarget.form?.requestSubmit()}
      className="h-11 w-full rounded-lg sm:w-auto border border-line px-3 text-base focus:border-ink"
    >
      {opciones.map(({ valor, texto }) => (
        <option key={valor} value={valor}>
          {texto}
        </option>
      ))}
    </select>
  );
}
