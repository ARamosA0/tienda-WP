import { type Producto, soles } from "./catalogo";

export function Carrito({
  productos,
  cantidades,
  onSumar,
  onQuitar,
}: {
  productos: Producto[];
  cantidades: Record<number, number>;
  onSumar: (id: number) => void;
  onQuitar: (id: number) => void;
}) {
  const enCarrito = productos.filter((producto) => cantidades[producto.id]);
  const total = enCarrito.reduce(
    (suma, producto) => suma + producto.precio_centimos * cantidades[producto.id],
    0,
  );

  return (
    <section aria-label="Carrito">
      <h2>Carrito</h2>
      <ul>
        {enCarrito.map((producto) => (
          <li key={producto.id}>
            {producto.nombre} ·{" "}
            <button aria-label="Quitar uno" onClick={() => onQuitar(producto.id)}>
              −
            </button>{" "}
            Cantidad: {cantidades[producto.id]}{" "}
            <button aria-label="Sumar uno" onClick={() => onSumar(producto.id)}>
              +
            </button>{" "}
            · Subtotal: {soles(producto.precio_centimos * cantidades[producto.id])}
          </li>
        ))}
      </ul>
      <p>Total: {soles(total)}</p>
    </section>
  );
}
