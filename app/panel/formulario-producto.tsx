"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { Campo } from "@/components/campo";
import { MENSAJE_PRECIO, precioEnCentimos } from "@/lib/precio";
import { clienteSupabaseNavegador } from "@/lib/supabase/navegador";
import { agregarProducto } from "./acciones";

// Códigos con los que el almacenamiento rechaza una foto (límites en supabase/migrations).
const mensajesFoto: Record<string, string> = {
  InvalidMimeType: "La foto debe ser JPG, PNG o WebP.",
  EntityTooLarge: "La foto debe pesar hasta 5 MB.",
};

// Botón "Agregar producto" que abre el formulario en un diálogo (pantalla completa en el celular).
export function FormularioProducto({ tiendaId }: { tiendaId: number }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardando, startTransition] = useTransition();

  // onSubmit y no action: React vacía los formularios con action al terminar,
  // aunque haya un error, y el dueño tendría que elegir la foto otra vez.
  function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    // En una transición, un error inesperado llega a la página de error.
    startTransition(async () => {
      const mensaje = await subirFotoYAgregar(new FormData(formulario));
      setError(mensaje);
      if (mensaje) return;
      formulario.reset();
      dialogo.current?.close();
    });
  }

  // Primero sube la foto a la carpeta de la tienda y después guarda el producto
  // con su dirección pública. Devuelve el mensaje de error, o null si lo guardó.
  async function subirFotoYAgregar(formulario: FormData) {
    // Antes de subir la foto, para no dejarla sin producto. Que sea mayor a 0 lo revisa la base.
    if (precioEnCentimos(String(formulario.get("precio"))) === null) return MENSAJE_PRECIO;

    const supabase = clienteSupabaseNavegador();
    const ruta = `${tiendaId}/${crypto.randomUUID()}`;
    const { error } = await supabase.storage.from("fotos").upload(ruta, formulario.get("foto") as File);
    if (error) {
      const mensaje = "code" in error && mensajesFoto[String(error.code)];
      if (mensaje) return mensaje;
      throw error;
    }

    formulario.delete("foto");
    formulario.set("tienda_id", String(tiendaId));
    formulario.set("foto_url", supabase.storage.from("fotos").getPublicUrl(ruta).data.publicUrl);
    return agregarProducto(formulario);
  }

  return (
    <>
      <button
        onClick={() => dialogo.current?.showModal()}
        className="h-11 rounded-lg bg-ink px-4 text-sm font-semibold text-white hover:bg-ink/90"
      >
        Agregar producto
      </button>
      <dialog
        ref={dialogo}
        aria-labelledby="titulo-agregar-producto"
        className="m-0 h-dvh max-h-none w-full max-w-none p-4 backdrop:bg-ink/40 sm:m-auto sm:h-fit sm:max-w-md sm:rounded-xl sm:p-6"
      >
        <h2 id="titulo-agregar-producto" className="text-lg font-semibold">
          Agregar producto
        </h2>
        <form onSubmit={guardar} className="mt-6 flex flex-col gap-5">
          <Campo etiqueta="Foto" name="foto" type="file" accept="image/jpeg,image/png,image/webp" required />
          <Campo etiqueta="Nombre" name="nombre" required />
          <Campo etiqueta="Descripción" name="descripcion" />
          <Campo etiqueta="Precio" prefijo="S/" name="precio" inputMode="decimal" required placeholder="35.50" />
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
          <button
            disabled={guardando}
            className="mt-2 h-12 rounded-lg bg-ink font-semibold text-white hover:bg-ink/90 disabled:opacity-50"
          >
            Guardar
          </button>
          <button
            type="button"
            onClick={() => dialogo.current?.close()}
            className="h-12 rounded-lg text-sm font-medium text-muted hover:text-ink"
          >
            Cancelar
          </button>
        </form>
      </dialog>
    </>
  );
}
