"use client";

import { useEffect, useState } from "react";
import type { Producto } from "@/lib/carrito";
import { Catalogo, type Categoria } from "./catalogo";
import { Carrito } from "./carrito";

export function Tienda({
  slug,
  productos,
  categorias,
  whatsapp,
}: {
  slug: string;
  productos: Producto[];
  categorias: Categoria[];
  whatsapp: string | null;
}) {
  const [cantidades, setCantidades] = useState<Record<string, number>>({});
  const clave = `carrito:${slug}`;

  // El carrito se guarda en la pestaña: sin esto se pierde al recargar o al volver de WhatsApp.
  // Si el navegador no deja guardar (cookies bloqueadas), funciona igual hasta salir de la página.
  useEffect(() => {
    try {
      const guardado = sessionStorage.getItem(clave);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- el servidor no tiene sessionStorage: leerlo antes haría que su HTML no coincida
      if (guardado) setCantidades(JSON.parse(guardado));
    } catch {}
  }, [clave]);

  useEffect(() => {
    // Vacío solo está al abrir, antes de leer lo guardado: al quitar un producto queda en 0.
    if (!Object.keys(cantidades).length) return;
    try {
      sessionStorage.setItem(clave, JSON.stringify(cantidades));
    } catch {}
  }, [clave, cantidades]);

  function sumarUno(clave: string) {
    setCantidades((actual) => ({ ...actual, [clave]: (actual[clave] ?? 0) + 1 }));
  }

  function quitarUno(clave: string) {
    setCantidades((actual) => ({ ...actual, [clave]: actual[clave] - 1 }));
  }

  return (
    <div className="lg:grid lg:grid-cols-[1fr_20rem] lg:items-start lg:gap-12">
      <Catalogo productos={productos} categorias={categorias} onAgregar={sumarUno} />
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
