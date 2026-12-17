"use client";

import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { Producto } from "@/app/[tienda]/catalogo";
import { Campo } from "@/components/campo";
import { errorDePrecio } from "@/lib/precio";
import { direccionDeFoto, MENSAJE_NOMBRE } from "@/lib/producto";
import { clienteSupabaseNavegador, sesionTerminada } from "@/lib/supabase/navegador";
import { errorDeVariantes } from "@/lib/variantes";
import { agregarProducto, editarProducto, recargar } from "./acciones";
import { EditorVariantes } from "./editor-variantes";
import type { Categoria } from "./categorias";

// Códigos con los que el almacenamiento rechaza una foto (límites en supabase/migrations).
const mensajesFoto: Record<string, string> = {
  InvalidMimeType: "La foto debe ser JPG, PNG o WebP.",
  EntityTooLarge: "La foto debe pesar hasta 5 MB.",
};

// Botón que abre el formulario en un diálogo (pantalla completa en el celular).
// Con producto es "Editar" y muestra sus datos; sin él es "Agregar producto".
export function FormularioProducto({
  tiendaId,
  producto,
  categorias = [],
}: {
  tiendaId: number;
  // Viene de la tabla del panel: con sus categorías, no con los ids del catálogo.
  producto?: Omit<Producto, "categoria_ids" | "descuentos"> & { categorias: Categoria[] };
  categorias?: Categoria[];
}) {
  const idTitulo = useId();
  const router = useRouter();
  const dialogo = useRef<HTMLDialogElement>(null);
  // Ruta de la foto elegida si ya se subió: al intentar de nuevo no se sube otra copia.
  const fotoSubida = useRef<string>(null);
  // Rutas de las fotos de los intentos de agregar que fallaron: alguno pudo guardarse.
  const fotosIntentadas = useRef<string[]>([]);
  // Campos que el dueño cambió al editar. Si un intento falla se siguen enviando,
  // aunque vuelvan a su valor de antes: ese intento pudo guardarse.
  const cambiados = useRef(new Set<string>());
  const [error, setError] = useState<string | null>(null);
  // Cambia al vaciar el formulario, para que el editor de variantes empiece de nuevo.
  const [vueltas, setVueltas] = useState(0);
  const [guardando, startTransition] = useTransition();

  // onSubmit y no action: React vacía los formularios con action al terminar,
  // aunque haya un error, y el dueño tendría que elegir la foto otra vez.
  function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    startTransition(async () => {
      const mensaje = await subirFotoYGuardar(formulario).catch(async (error) => {
        // Se cortó la conexión o es un error que no se espera: el diálogo sigue abierto con lo escrito.
        console.error(error);
        if (await sesionTerminada()) {
          return "Tu sesión terminó. Entra otra vez en otra pestaña y vuelve a guardar aquí.";
        }
        return "No pudimos guardar el producto. Revisa tu conexión e intenta de nuevo.";
      });
      setError(mensaje);
      if (mensaje) return;
      formulario.reset();
      setVueltas((v) => v + 1);
      fotoSubida.current = null;
      fotosIntentadas.current = [];
      dialogo.current?.close();
      // Otra página o una búsqueda no muestran el producto nuevo. La tabla sin nada de eso, sí: va primero.
      if (!producto && window.location.search) router.push("/panel");
    });
  }

  // Primero sube la foto a la carpeta de la tienda y después guarda el producto
  // con la ruta de su foto. Devuelve el mensaje de error, o null si lo guardó.
  async function subirFotoYGuardar(elemento: HTMLFormElement) {
    const formulario = new FormData(elemento);
    // Se revisa antes de subir la foto, para no dejarla sin producto.
    if (!String(formulario.get("nombre")).trim()) return MENSAJE_NOMBRE;
    const errorPrecio = errorDePrecio(String(formulario.get("precio")));
    if (errorPrecio) return errorPrecio;
    const errorVariantes = errorDeVariantes(JSON.parse(String(formulario.get("variantes"))));
    if (errorVariantes) return errorVariantes;

    const foto = formulario.get("foto") as File;
    // Sin elegir una foto llega un archivo sin nombre. Solo pasa al editar: al agregar es obligatoria.
    if (foto.name && !fotoSubida.current) {
      const ruta = `${tiendaId}/${crypto.randomUUID()}`;
      const { error } = await clienteSupabaseNavegador()
        .storage.from("fotos")
        .upload(ruta, foto);
      if (error) {
        const mensaje = "code" in error && mensajesFoto[String(error.code)];
        if (mensaje) return mensaje;
        throw error;
      }
      fotoSubida.current = ruta;
    }

    // Al servidor va la ruta de la foto, no el archivo.
    formulario.delete("foto");
    if (fotoSubida.current) formulario.set("foto", fotoSubida.current);
    if (producto) {
      // Solo se envía lo que cambió: lo demás puede ser viejo si el producto se editó en otra pestaña.
      const campos = [...elemento.querySelectorAll<HTMLInputElement>("input[name]:not([type=file])")];
      for (const campo of campos) {
        // Las variantes van en un campo oculto, que guarda en data-inicial cómo estaban.
        const cambio =
          campo.type === "checkbox" || campo.type === "radio"
            ? campo.checked !== campo.defaultChecked
            : campo.value !== (campo.dataset.inicial ?? campo.defaultValue);
        if (cambio) cambiados.current.add(campo.name);
      }
      // Después de mirarlos todos: las casillas de las categorías, y los radios del descuento, comparten el nombre.
      for (const campo of campos) if (!cambiados.current.has(campo.name)) formulario.delete(campo.name);
      if (!cambiados.current.size && !fotoSubida.current) return null;
      return editarProducto(producto.id, formulario);
    }
    formulario.set("tienda_id", String(tiendaId));
    for (const ruta of fotosIntentadas.current) formulario.append("foto_intentada", ruta);
    fotosIntentadas.current.push(formulario.get("foto") as string);
    return agregarProducto(formulario);
  }

  return (
    <>
      <button
        onClick={() => dialogo.current?.showModal()}
        aria-label={producto && `Editar ${producto.nombre}`}
        className={`h-11 rounded-lg text-sm ${producto ? "border border-line px-3 font-medium hover:border-ink" : "bg-ink px-4 font-semibold text-white hover:bg-ink/90"}`}
      >
        {producto ? "Editar" : "Agregar producto"}
      </button>
      <dialog
        ref={dialogo}
        // Mientras se guarda no se cierra con Esc. onCancel es para los navegadores sin closedby.
        closedby={guardando ? "none" : "closerequest"}
        onCancel={(evento) => guardando && evento.preventDefault()}
        // Al editar, cerrar sin guardar descarta lo escrito. Al agregar se conserva, por si fue sin querer,
        // salvo si un intento falló: pudo guardarse, y seguir desde ahí cambiaría ese producto.
        onClose={(evento) => {
          if (!producto && !fotosIntentadas.current.length) return;
          if (error) recargar().catch(console.error);
          evento.currentTarget.querySelector("form")?.reset();
          setVueltas((v) => v + 1);
          fotoSubida.current = null;
          fotosIntentadas.current = [];
          cambiados.current.clear();
          setError(null);
        }}
        aria-labelledby={idTitulo}
        className="m-0 h-dvh max-h-none w-full max-w-none p-4 backdrop:bg-ink/40 sm:m-auto sm:h-fit sm:max-h-[calc(100dvh-2rem)] sm:max-w-md sm:rounded-xl sm:p-6"
      >
        <h2 id={idTitulo} className="text-lg font-semibold">
          {producto ? "Editar producto" : "Agregar producto"}
        </h2>
        <form onSubmit={guardar} className="mt-6 flex flex-col gap-5">
          {/* Los datos ya se leyeron: lo que se cambie mientras se guarda se perdería. */}
          <fieldset disabled={guardando} className="contents">
            {producto && (
              // eslint-disable-next-line @next/next/no-img-element -- igual que en el catálogo
              <img
                src={direccionDeFoto(producto.foto)}
                alt="Foto actual"
                width={96}
                height={96}
                className="aspect-square w-24 rounded-lg bg-photo object-cover"
              />
            )}
            <Campo
              etiqueta="Foto"
              name="foto"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              required={!producto}
              onChange={() => {
                fotoSubida.current = null;
              }}
            />
            <Campo etiqueta="Nombre" name="nombre" required defaultValue={producto?.nombre} />
            <Campo etiqueta="Descripción" name="descripcion" defaultValue={producto?.descripcion} />
            <Campo
              etiqueta="Precio"
              prefijo="S/"
              name="precio"
              inputMode="decimal"
              required
              placeholder="35.50"
              defaultValue={producto && (producto.precio_centimos / 100).toFixed(2)}
            />
            {/* group: el campo del porcentaje o del monto se ve solo con el suyo elegido. */}
            <fieldset className="group flex flex-col gap-3">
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
                      defaultChecked={!valor}
                      className="absolute inset-0 cursor-pointer appearance-none rounded-lg"
                    />
                    {nombre}
                  </label>
                ))}
              </div>
              <div className="hidden group-has-[[value=porcentaje]:checked]:block">
                <Campo etiqueta="Porcentaje de descuento" name="descuento_porcentaje" inputMode="numeric" placeholder="25" />
              </div>
              <div className="hidden group-has-[[value=monto]:checked]:block">
                <Campo
                  etiqueta="Monto de descuento"
                  prefijo="S/"
                  name="descuento_monto"
                  inputMode="decimal"
                  placeholder="10.00"
                />
              </div>
              <div className="hidden gap-3 group-has-[[value=porcentaje]:checked]:grid group-has-[[value=monto]:checked]:grid sm:grid-cols-2">
                <Campo etiqueta="Desde (opcional)" name="descuento_desde" type="date" />
                <Campo etiqueta="Hasta (opcional)" name="descuento_hasta" type="date" />
              </div>
            </fieldset>
            {categorias.length > 0 && (
              // Empieza de nuevo si cambian las categorías guardadas del producto.
              <fieldset key={JSON.stringify(producto?.categorias)} className="flex flex-col gap-2">
                <legend className="mb-1.5 text-sm font-medium">Categorías (opcional)</legend>
                {/* Va siempre, vacío: así, al desmarcar todas, "categorias" llega igual. */}
                <input type="hidden" name="categorias" value="" />
                <div className="flex flex-wrap gap-2">
                  {categorias.map((categoria) => (
                    <label
                      key={categoria.id}
                      className="relative flex min-h-11 items-center rounded-lg border border-line px-3 py-2 text-sm wrap-anywhere has-checked:border-ink has-checked:bg-ink has-checked:text-white has-focus-visible:outline-2"
                    >
                      {/* Cubre toda la etiqueta, para tocarla en cualquier parte. */}
                      <input
                        type="checkbox"
                        name="categorias"
                        value={categoria.id}
                        defaultChecked={producto?.categorias.some(({ id }) => id === categoria.id)}
                        className="absolute inset-0 cursor-pointer appearance-none rounded-lg"
                      />
                      {categoria.nombre}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            {/* Empieza de nuevo al vaciar el formulario, y si cambian las variantes guardadas. */}
            <EditorVariantes
              key={`${vueltas} ${JSON.stringify(producto?.variantes)}`}
              guardadas={producto?.variantes}
            />
            {error && (
              <p role="alert" className="text-sm text-red-700">
                {error}
              </p>
            )}
            <button className="mt-2 h-12 rounded-lg bg-ink font-semibold text-white hover:bg-ink/90 disabled:opacity-50">
              Guardar
            </button>
            <button
              type="button"
              onClick={() => dialogo.current?.close()}
              className="h-12 rounded-lg text-sm font-medium text-muted hover:text-ink disabled:opacity-50"
            >
              Cancelar
            </button>
          </fieldset>
        </form>
      </dialog>
    </>
  );
}
