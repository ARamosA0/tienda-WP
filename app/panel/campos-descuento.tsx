import { Campo } from "@/components/campo";
import { etiquetaDe } from "@/lib/descuento";

// El descuento propio de un producto o de una categoría, como en la base: porcentaje o monto, y las
// fechas como "2026-12-17".
export type DescuentoGuardado = {
  descuento_porcentaje: number | null;
  descuento_centimos: number | null;
  descuento_desde: string | null;
  descuento_hasta: string | null;
};

// "Sin descuento", "Porcentaje" o "Monto fijo", su valor y las fechas, con lo guardado. Los lee
// datosDelDescuento (acciones.ts). group: el campo del porcentaje o del monto se ve solo con el suyo
// elegido. Empieza de nuevo si cambia el descuento guardado.
export function CamposDescuento({ guardado }: { guardado?: DescuentoGuardado }) {
  return (
    <fieldset
      key={JSON.stringify([
        guardado?.descuento_porcentaje,
        guardado?.descuento_centimos,
        guardado?.descuento_desde,
        guardado?.descuento_hasta,
      ])}
      className="group flex flex-col gap-3"
    >
      <legend className="mb-1.5 text-sm font-medium">Descuento (opcional)</legend>
      <div className="flex flex-wrap gap-2">
        {[
          ["", "Sin descuento"],
          ["porcentaje", "Porcentaje"],
          ["monto", "Monto fijo"],
        ].map(([valor, nombre]) => (
          <label
            key={valor}
            className="relative flex min-h-11 items-center rounded-lg border border-line px-3 py-2 text-sm has-checked:border-ink has-checked:bg-ink has-checked:text-white has-focus-visible:outline-2"
          >
            <input
              type="radio"
              name="descuento"
              value={valor}
              defaultChecked={
                valor ===
                (guardado?.descuento_porcentaje ? "porcentaje" : guardado?.descuento_centimos ? "monto" : "")
              }
              // Sin descuento las fechas no se ven: deshabilitadas, una a medio escribir no bloquea Guardar.
              onChange={(evento) => {
                for (const nombre of ["descuento_desde", "descuento_hasta"]) {
                  (evento.currentTarget.form!.elements.namedItem(nombre) as HTMLInputElement).disabled = !valor;
                }
              }}
              className="absolute inset-0 cursor-pointer appearance-none rounded-lg"
            />
            {nombre}
          </label>
        ))}
      </div>
      <div className="hidden group-has-[[value=porcentaje]:checked]:block">
        <Campo
          etiqueta="Porcentaje de descuento"
          name="descuento_porcentaje"
          inputMode="numeric"
          placeholder="25"
          defaultValue={guardado?.descuento_porcentaje ?? ""}
        />
      </div>
      <div className="hidden group-has-[[value=monto]:checked]:block">
        <Campo
          etiqueta="Monto de descuento"
          prefijo="S/"
          name="descuento_monto"
          inputMode="decimal"
          placeholder="10.00"
          defaultValue={guardado?.descuento_centimos ? (guardado.descuento_centimos / 100).toFixed(2) : ""}
        />
      </div>
      <div className="hidden gap-3 group-has-[[value=porcentaje]:checked]:grid group-has-[[value=monto]:checked]:grid sm:grid-cols-2">
        <Campo
          etiqueta="Desde (opcional)"
          name="descuento_desde"
          type="date"
          defaultValue={guardado?.descuento_desde ?? ""}
        />
        <Campo
          etiqueta="Hasta (opcional)"
          name="descuento_hasta"
          type="date"
          defaultValue={guardado?.descuento_hasta ?? ""}
        />
      </div>
    </fieldset>
  );
}

// Las fechas son días ("2026-01-05"): en UTC, para que no se corran al día anterior.
const dia = new Intl.DateTimeFormat("es-PE", { dateStyle: "medium", timeZone: "UTC" });

// "Descuento: -25%, del 5 ene. 2026 al 10 ene. 2099", y un aviso si hoy (en Lima) no vale.
// Nada si no tiene descuento.
export function LineaDescuento({ guardado }: { guardado: DescuentoGuardado }) {
  const { descuento_porcentaje: porcentaje, descuento_centimos: centimos, descuento_desde: desde, descuento_hasta: hasta } =
    guardado;
  if (!porcentaje && !centimos) return null;
  const formato = (fecha: string) => dia.format(new Date(fecha));
  const fechas =
    desde && hasta
      ? `, del ${formato(desde)} al ${formato(hasta)}`
      : desde
        ? `, desde el ${formato(desde)}`
        : hasta
          ? `, hasta el ${formato(hasta)}`
          : "";
  // Las fechas como "2026-12-17" se comparan bien como texto.
  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
  const vigente = (!desde || desde <= hoy) && (!hasta || hoy <= hasta);
  return (
    <span className="block text-sm font-normal text-muted">
      Descuento: {etiquetaDe({ porcentaje, centimos })}
      {fechas}
      {!vigente && <span className="text-red-700"> · No vigente hoy</span>}
    </span>
  );
}
