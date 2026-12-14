"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { Campo } from "@/components/campo";
import { errorDePrecio } from "@/lib/precio";
import { MENSAJE_NOMBRE } from "@/lib/producto";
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
  // Ruta de la foto elegida si ya se subió: al intentar de nuevo no se sube otra copia.
  const fotoSubida = useRef<string>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardando, startTransition] = useTransition();

  // onSubmit y no action: React vacía los formularios con action al terminar,
  // aunque haya un error, y el dueño tendría que elegir la foto otra vez.
  function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    startTransition(async () => {
      const mensaje = await subirFotoYAgregar(new FormData(formulario)).catch((error) => {
        // Se cortó la conexión o es un error que no se espera: el diálogo sigue abierto con lo escrito.
        console.error(error);
        return "No pudimos guardar el producto. Revisa tu conexión e intenta de nuevo.";
      });
      setError(mensaje);
      if (mensaje) return;
      formulario.reset();
      fotoSubida.current = null;
      dialogo.current?.close();
    });
  }

  // Primero sube la foto a la carpeta de la tienda y después guarda el producto
  // con la ruta de su foto. Devuelve el mensaje de error, o null si lo guardó.
  async function subirFotoYAgregar(formulario: FormData) {
    // Se revisa antes de subir la foto, para no dejarla sin producto.
    if (!String(formulario.get("nombre")).trim()) return MENSAJE_NOMBRE;
    const errorPrecio = errorDePrecio(String(formulario.get("precio")));
    if (errorPrecio) return errorPrecio;

    if (!fotoSubida.current) {
      const ruta = `${tiendaId}/${crypto.randomUUID()}`;
      const { error } = await clienteSupabaseNavegador()
        .storage.from("fotos")
        .upload(ruta, formulario.get("foto") as File);
      if (error) {
        const mensaje = "code" in error && mensajesFoto[String(error.code)];
        if (mensaje) return mensaje;
        throw error;
      }
      fotoSubida.current = ruta;
    }

    formulario.set("tienda_id", String(tiendaId));
    formulario.set("foto", fotoSubida.current);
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
        // Mientras se guarda no se cierra con Esc. onCancel es para los navegadores sin closedby.
        closedby={guardando ? "none" : "closerequest"}
        onCancel={(evento) => guardando && evento.preventDefault()}
        aria-labelledby="titulo-agregar-producto"
        className="m-0 h-dvh max-h-none w-full max-w-none p-4 backdrop:bg-ink/40 sm:m-auto sm:h-fit sm:max-w-md sm:rounded-xl sm:p-6"
      >
        <h2 id="titulo-agregar-producto" className="text-lg font-semibold">
          Agregar producto
        </h2>
        <form onSubmit={guardar} className="mt-6 flex flex-col gap-5">
          <Campo
            etiqueta="Foto"
            name="foto"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            required
            onChange={() => {
              fotoSubida.current = null;
            }}
          />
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
            disabled={guardando}
            onClick={() => dialogo.current?.close()}
            className="h-12 rounded-lg text-sm font-medium text-muted hover:text-ink disabled:opacity-50"
          >
            Cancelar
          </button>
        </form>
      </dialog>
    </>
  );
}
