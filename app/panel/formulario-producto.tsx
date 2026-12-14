"use client";

import { useRef } from "react";
import { Campo } from "@/components/campo";
import { clienteSupabaseNavegador } from "@/lib/supabase/navegador";
import { agregarProducto } from "./acciones";

// Botón "Agregar producto" que abre el formulario en un diálogo (pantalla completa en el celular).
export function FormularioProducto({ tiendaId }: { tiendaId: number }) {
  const dialogo = useRef<HTMLDialogElement>(null);

  // Primero sube la foto a la carpeta de la tienda y después guarda el producto
  // con su dirección pública.
  async function subirFotoYAgregar(formulario: FormData) {
    const supabase = clienteSupabaseNavegador();
    const ruta = `${tiendaId}/${crypto.randomUUID()}`;
    const { error } = await supabase.storage.from("fotos").upload(ruta, formulario.get("foto") as File);
    if (error) throw error;

    formulario.delete("foto");
    formulario.set("tienda_id", String(tiendaId));
    formulario.set("foto_url", supabase.storage.from("fotos").getPublicUrl(ruta).data.publicUrl);
    await agregarProducto(formulario);
    dialogo.current?.close();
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
        className="m-0 h-dvh max-h-none w-full max-w-none p-4 backdrop:bg-ink/40 sm:m-auto sm:h-auto sm:max-w-md sm:rounded-xl sm:p-6"
      >
        <h2 id="titulo-agregar-producto" className="text-lg font-semibold">
          Agregar producto
        </h2>
        <form action={subirFotoYAgregar} className="mt-6 flex flex-col gap-5">
          <Campo etiqueta="Foto" name="foto" type="file" accept="image/jpeg,image/png,image/webp" required />
          <Campo etiqueta="Nombre" name="nombre" required />
          <Campo etiqueta="Descripción" name="descripcion" />
          <Campo etiqueta="Precio" prefijo="S/" name="precio" inputMode="decimal" required placeholder="35.50" />
          <button className="mt-2 h-12 rounded-lg bg-ink font-semibold text-white hover:bg-ink/90">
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
