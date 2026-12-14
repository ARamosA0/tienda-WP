import type { ComponentProps } from "react";

// Campo de formulario con su etiqueta. Letra de 16 px para que el iPhone no haga zoom al escribir.
export function Campo({
  etiqueta,
  prefijo,
  ...input
}: { etiqueta: string; prefijo?: string } & ComponentProps<"input">) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium">
      {etiqueta}
      <span className="flex items-center gap-2">
        {prefijo && <span className="text-base font-normal text-muted">{prefijo}</span>}
        <input
          {...input}
          className="h-12 w-full rounded-lg border border-line px-3 text-base font-normal file:mr-3 file:h-full file:font-medium file:underline file:underline-offset-4 focus:border-ink"
        />
      </span>
    </label>
  );
}
