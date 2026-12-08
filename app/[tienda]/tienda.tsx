"use client";

import { useState } from "react";
import { Catalogo, type Producto } from "./catalogo";
import { Carrito } from "./carrito";

export function Tienda({ productos }: { productos: Producto[] }) {
  const [cantidades, setCantidades] = useState<Record<number, number>>({});

  function sumarUno(id: number) {
    setCantidades((actual) => ({ ...actual, [id]: (actual[id] ?? 0) + 1 }));
  }

  function quitarUno(id: number) {
    setCantidades((actual) => ({ ...actual, [id]: actual[id] - 1 }));
  }

  return (
    <>
      <Catalogo productos={productos} onAgregar={sumarUno} />
      <Carrito
        productos={productos}
        cantidades={cantidades}
        onSumar={sumarUno}
        onQuitar={quitarUno}
      />
    </>
  );
}
