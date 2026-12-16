import { quitarCategoria } from "./acciones";
import { FormularioCategoria } from "./formulario-categoria";
import { Quitar } from "./quitar";
import { RenombrarCategoria } from "./renombrar-categoria";

export type Categoria = { id: number; nombre: string };

export function Categorias({ tiendaId, categorias }: { tiendaId: number; categorias: Categoria[] }) {
  return (
    <section className="mt-12">
      <h2 className="text-lg font-semibold">Categorías</h2>
      <ul aria-label="Categorías" className="mt-4 flex flex-col divide-y divide-line">
        {categorias.map((categoria) => (
          <li key={categoria.id} className="flex items-center justify-between gap-2 py-2">
            <span className="wrap-anywhere">{categoria.nombre}</span>
            <div className="flex shrink-0 gap-2">
              <RenombrarCategoria id={categoria.id} nombre={categoria.nombre} />
              <Quitar
                id={categoria.id}
                nombre={categoria.nombre}
                elemento="la categoría"
                aviso="Sus productos siguen en tu tienda, sin esta categoría."
                action={quitarCategoria}
              />
            </div>
          </li>
        ))}
      </ul>
      <FormularioCategoria tiendaId={tiendaId} />
    </section>
  );
}
