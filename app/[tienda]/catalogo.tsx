export type Producto = {
  id: number;
  nombre: string;
  descripcion: string;
  precio_centimos: number;
  foto_url: string;
};

export function soles(centimos: number) {
  return `S/ ${(centimos / 100).toFixed(2)}`;
}

export function Catalogo({
  productos,
  onAgregar,
}: {
  productos: Producto[];
  onAgregar: (id: number) => void;
}) {
  return productos.map((producto) => (
    <article key={producto.id}>
      {/* eslint-disable-next-line @next/next/no-img-element -- las fotos vendrán de Supabase Storage */}
      <img src={producto.foto_url} alt={producto.nombre} width={300} height={300} />
      <h2>{producto.nombre}</h2>
      <p>{producto.descripcion}</p>
      <p>{soles(producto.precio_centimos)}</p>
      <button onClick={() => onAgregar(producto.id)}>Agregar</button>
    </article>
  ));
}
