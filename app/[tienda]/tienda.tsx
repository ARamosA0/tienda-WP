"use client";

import { useState } from "react";
import { Catalogo, type Producto } from "./catalogo";
import { Carrito } from "./carrito";

export function Tienda({ productos, whatsapp }: { productos: Producto[]; whatsapp: string | null }) {
  const [cantidades, setCantidades] = useState<Record<number, number>>({});

  function sumarUno(id: number) {
    setCantidades((actual) => ({ ...actual, [id]: (actual[id] ?? 0) + 1 }));
  }

  function quitarUno(id: number) {
    setCantidades((actual) => ({ ...actual, [id]: actual[id] - 1 }));
  }

  return (
    <div className="lg:grid lg:grid-cols-[1fr_20rem] lg:items-start lg:gap-12">
      <Catalogo productos={productos} onAgregar={sumarUno} />
      <Carrito
        productos={productos}
        cantidades={cantidades}
        whatsapp={whatsapp}
        onSumar={sumarUno}
        onQuitar={quitarUno}
      />
    </div>
  );
}
