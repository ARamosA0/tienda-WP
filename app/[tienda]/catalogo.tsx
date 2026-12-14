import { soles } from "@/lib/precio";
import { direccionDeFoto } from "@/lib/producto";

export type Producto = {
  id: number;
  nombre: string;
  descripcion: string;
  precio_centimos: number;
  foto: string;
};

export function Catalogo({
  productos,
  onAgregar,
}: {
  productos: Producto[];
  onAgregar: (id: number) => void;
}) {
  return (
    <div className="grid gap-y-8 sm:grid-cols-3 sm:gap-x-4 sm:gap-y-10">
      {productos.map((producto) => (
        <article
          key={producto.id}
          className="grid grid-cols-[6rem_1fr] gap-x-4 sm:flex sm:flex-col"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- las fotos vienen de Supabase Storage */}
          <img
            // Antes de src: si va después, algunos navegadores ya empezaron a descargar la foto.
            loading="lazy"
            src={direccionDeFoto(producto.foto)}
            alt={producto.nombre}
            width={300}
            height={300}
            className="row-span-4 aspect-square w-full self-start rounded-lg bg-photo object-cover sm:self-auto"
          />
          <h2 className="font-semibold leading-snug wrap-anywhere sm:mt-3">{producto.nombre}</h2>
          <p className="mt-1 text-sm wrap-anywhere text-muted">{producto.descripcion}</p>
          <p className="mt-auto pt-2 font-semibold tabular-nums">
            {soles(producto.precio_centimos)}
          </p>
          <button
            onClick={() => onAgregar(producto.id)}
            className="mt-3 h-11 rounded-lg lg:h-10 border border-ink text-sm font-semibold transition-colors hover:bg-ink hover:text-white"
          >
            Agregar
          </button>
        </article>
      ))}
    </div>
  );
}
