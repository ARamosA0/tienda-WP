"use client";

import { useState } from "react";

export type Producto = {
  id: number;
  nombre: string;
  descripcion: string;
  precio_centimos: number;
  foto_url: string;
};

function soles(centimos: number) {
  return `S/ ${(centimos / 100).toFixed(2)}`;
}

export function Catalogo({ productos }: { productos: Producto[] }) {
  const [cantidades, setCantidades] = useState<Record<number, number>>({});
  const enCarrito = productos.filter((producto) => cantidades[producto.id]);
  const total = enCarrito.reduce(
    (suma, producto) => suma + producto.precio_centimos * cantidades[producto.id],
    0,
  );

  function sumarUno(id: number) {
    setCantidades((actual) => ({ ...actual, [id]: (actual[id] ?? 0) + 1 }));
  }

  function quitarUno(id: number) {
    setCantidades((actual) => ({ ...actual, [id]: actual[id] - 1 }));
  }

  return (
    <>
      {productos.map((producto) => (
        <article key={producto.id}>
          {/* eslint-disable-next-line @next/next/no-img-element -- las fotos vendrán de Supabase Storage */}
          <img src={producto.foto_url} alt={producto.nombre} width={300} height={300} />
          <h2>{producto.nombre}</h2>
          <p>{producto.descripcion}</p>
          <p>{soles(producto.precio_centimos)}</p>
          <button onClick={() => sumarUno(producto.id)}>Agregar</button>
        </article>
      ))}
      <section aria-label="Carrito">
        <h2>Carrito</h2>
        <ul>
          {enCarrito.map((producto) => (
            <li key={producto.id}>
              {producto.nombre} ·{" "}
              <button aria-label="Quitar uno" onClick={() => quitarUno(producto.id)}>
                −
              </button>{" "}
              Cantidad: {cantidades[producto.id]}{" "}
              <button aria-label="Sumar uno" onClick={() => sumarUno(producto.id)}>
                +
              </button>{" "}
              · Subtotal:{" "}
              {soles(producto.precio_centimos * cantidades[producto.id])}
            </li>
          ))}
        </ul>
        <p>Total: {soles(total)}</p>
      </section>
    </>
  );
}
