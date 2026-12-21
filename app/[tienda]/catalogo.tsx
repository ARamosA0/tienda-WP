"use client";

import { useState } from "react";
import { conDescuento, etiquetaDe, type Descuento } from "@/lib/descuento";
import { soles } from "@/lib/precio";
import { direccionDeFoto } from "@/lib/producto";

export type Producto = {
  id: number;
  nombre: string;
  descripcion: string;
  precio_centimos: number;
  foto: string;
  categoria_ids: number[];
  descuentos: Descuento[];
  // Las subvariantes tienen el id de su variante en variante_id.
  variantes: Variante[];
};

export type Variante = {
  id: number;
  nombre: string;
  variante_id: number | null;
  precio_centimos: number | null;
  descripcion: string;
};

// id es la variante o subvariante (vacío en un producto sin variantes), y varianteId su variante.
type Opcion = { id?: number; varianteId?: number; clave: string; nombre: string; precio_centimos: number };

// Lo que el cliente puede agregar al carrito, con su nombre y su precio ya rebajado: el producto si
// no tiene variantes; si tiene, las variantes sin subvariantes y las subvariantes. antes es el precio
// sin el descuento, y descuento el que se aplicó, o null.
export function opcionesDe(producto: Producto) {
  return opcionesSinDescuento(producto).map((opcion) => {
    const { precio, descuento } = conDescuento(opcion.precio_centimos, producto.descuentos);
    return { ...opcion, antes: opcion.precio_centimos, precio_centimos: precio, descuento };
  });
}

function opcionesSinDescuento(producto: Producto): Opcion[] {
  const variantes = producto.variantes.filter((variante) => !variante.variante_id);
  if (!variantes.length) {
    return [{ clave: claveDe(producto), nombre: producto.nombre, precio_centimos: producto.precio_centimos }];
  }
  return variantes.flatMap((variante) => {
    const subvariantes = producto.variantes.filter((otra) => otra.variante_id === variante.id);
    return (subvariantes.length ? subvariantes : [undefined]).map((subvariante) => ({
      id: (subvariante ?? variante).id,
      varianteId: variante.id,
      clave: claveDe(producto, (subvariante ?? variante).id),
      nombre: `${producto.nombre} (${subvariante ? `${variante.nombre}, ${subvariante.nombre}` : variante.nombre})`,
      // Sin precio propio, una subvariante cuesta lo que su variante, y una variante lo que el producto.
      precio_centimos: subvariante?.precio_centimos ?? variante.precio_centimos ?? producto.precio_centimos,
    }));
  });
}

// Lo que el cliente agrega al carrito: el producto, o la variante que eligió.
export const claveDe = (producto: Producto, varianteId?: number) =>
  varianteId ? `v${varianteId}` : `p${producto.id}`;

export type Categoria = { id: number; nombre: string };

// categorias: las que tienen productos activos, en orden alfabético.
export function Catalogo({
  productos,
  categorias,
  onAgregar,
}: {
  productos: Producto[];
  categorias: Categoria[];
  onAgregar: (clave: string) => void;
}) {
  // Sin elegir es "Todas".
  const [categoriaElegida, setCategoriaId] = useState<number>();
  // Al volver al catálogo dentro de la app, Next conserva lo elegido aunque el dueño ya lo haya quitado.
  const categoriaId = categorias.some(({ id }) => id === categoriaElegida) ? categoriaElegida : undefined;
  const visibles = productos.filter((producto) => !categoriaId || producto.categoria_ids.includes(categoriaId));

  return (
    <div>
      {categorias.length > 0 && (
        // En el celular, si no entran, se desplazan de lado. min-w-0: un fieldset se estira a su
        // contenido aunque se desplace, y ensancharía la página.
        <fieldset className="mb-6 flex min-w-0 gap-2 overflow-x-auto pb-1">
          <legend className="sr-only">Categorías</legend>
          {[{ id: undefined, nombre: "Todas" }, ...categorias].map((categoria) => (
            <label
              key={categoria.id ?? 0}
              className="relative flex min-h-11 shrink-0 items-center rounded-full border border-line px-4 text-sm has-checked:border-ink has-checked:bg-ink has-checked:text-white has-focus-visible:outline-2 lg:min-h-9"
            >
              <input
                type="radio"
                name="categoria"
                checked={categoriaId === categoria.id}
                onChange={() => setCategoriaId(categoria.id)}
                // Invisible y encima de todo el botón: el toque cae en el radio.
                className="absolute inset-0 cursor-pointer appearance-none rounded-full"
              />
              {categoria.nombre}
            </label>
          ))}
        </fieldset>
      )}
      <div className="grid gap-y-8 sm:grid-cols-3 sm:gap-x-4 sm:gap-y-10">
        {visibles.map((producto) => (
          <Tarjeta key={producto.id} producto={producto} onAgregar={onAgregar} />
        ))}
      </div>
    </div>
  );
}

function Tarjeta({ producto, onAgregar }: { producto: Producto; onAgregar: (clave: string) => void }) {
  const [varianteElegida, setVarianteId] = useState<number>();
  const [subvarianteElegida, setSubvarianteId] = useState<number>();
  // "Elige una opción": tocó "Agregar" sin elegir hasta el final.
  const [falta, setFalta] = useState(false);
  const variantes = producto.variantes.filter((variante) => !variante.variante_id);
  // Al volver al catálogo dentro de la app, Next conserva lo elegido aunque el dueño ya lo haya quitado.
  const variante = variantes.find((otra) => otra.id === varianteElegida);
  const varianteId = variante?.id;
  const subvariantes = producto.variantes.filter((otra) => varianteId && otra.variante_id === varianteId);
  const subvariante = subvariantes.find((otra) => otra.id === subvarianteElegida);
  const subvarianteId = subvariante?.id;
  // Lo que se agrega: la subvariante si la variante tiene, o la variante.
  const elegida = subvariantes.length ? subvarianteId : varianteId;
  // Precios de lo que todavía se puede agregar: las opciones que caben en lo elegido.
  // Si no cuestan todas lo mismo, se muestra "Desde" y el más bajo, ya rebajado.
  const posibles = opcionesDe(producto)
    .filter((opcion) => !varianteId || opcion.varianteId === varianteId)
    .filter((opcion) => !subvarianteId || opcion.id === subvarianteId);
  const mejor = posibles.reduce((uno, otro) => (otro.precio_centimos < uno.precio_centimos ? otro : uno));

  return (
    <article className="grid grid-cols-[6rem_1fr] gap-x-4 sm:flex sm:flex-col">
      {/* eslint-disable-next-line @next/next/no-img-element -- las fotos vienen de Supabase Storage */}
      <img
        // Antes de src: si va después, algunos navegadores ya empezaron a descargar la foto.
        loading="lazy"
        src={direccionDeFoto(producto.foto)}
        alt={producto.nombre}
        width={300}
        height={300}
        className="row-span-5 aspect-square w-full self-start rounded-lg bg-photo object-cover sm:self-auto"
      />
      <h2 className="font-semibold leading-snug wrap-anywhere sm:mt-3">{producto.nombre}</h2>
      <p className="mt-1 text-sm wrap-anywhere text-muted">{producto.descripcion}</p>
      <p className="mt-auto flex flex-wrap items-baseline gap-x-2 pt-2 font-semibold tabular-nums">
        {mejor.descuento && (
          <s className="font-normal text-muted">
            <span className="sr-only">Antes </span>
            {soles(mejor.antes)}
          </s>
        )}
        <span>
          {posibles.some((otro) => otro.precio_centimos !== mejor.precio_centimos) && "Desde "}
          {soles(mejor.precio_centimos)}
        </span>
        {mejor.descuento && (
          <span className="rounded-md bg-ink px-1.5 text-xs text-white">{etiquetaDe(mejor.descuento)}</span>
        )}
      </p>
      {variantes.length > 0 && (
        <div className="mt-3 flex flex-col gap-2">
          <Opciones
            titulo="Opciones"
            grupo={`variante-${producto.id}`}
            opciones={variantes}
            elegida={varianteId}
            onElegir={(id) => {
              setVarianteId(id);
              setSubvarianteId(undefined);
              setFalta(false);
            }}
          />
          {subvariantes.length > 0 && (
            <Opciones
              titulo={`Opciones de ${variante?.nombre}`}
              grupo={`subvariante-${producto.id}`}
              opciones={subvariantes}
              elegida={subvarianteId}
              onElegir={(id) => {
                setSubvarianteId(id);
                setFalta(false);
              }}
            />
          )}
          {[variante, subvariante].map(
            (opcion) =>
              opcion?.descripcion && (
                <p key={opcion.id} className="text-sm wrap-anywhere text-muted">
                  {opcion.descripcion}
                </p>
              ),
          )}
          {falta && (
            <p role="alert" className="text-sm text-red-700">
              Elige una opción.
            </p>
          )}
        </div>
      )}
      <button
        onClick={() => {
          if (!variantes.length) onAgregar(claveDe(producto));
          else if (elegida) onAgregar(claveDe(producto, elegida));
          else setFalta(true);
        }}
        className="mt-3 h-11 rounded-lg lg:h-10 border border-ink text-sm font-semibold transition-colors hover:bg-ink hover:text-white"
      >
        Agregar
      </button>
    </article>
  );
}

// Botones para elegir una opción. Por dentro son radios: funcionan con teclado y con lector de pantalla.
function Opciones({
  titulo,
  grupo,
  opciones,
  elegida,
  onElegir,
}: {
  titulo: string;
  grupo: string;
  opciones: { id: number; nombre: string }[];
  elegida?: number;
  onElegir: (id: number) => void;
}) {
  return (
    <fieldset className="flex flex-wrap gap-2">
      <legend className="sr-only">{titulo}</legend>
      {opciones.map((opcion) => (
        <label
          key={opcion.id}
          className="relative flex min-h-11 items-center py-2 rounded-lg border border-line px-3 text-sm wrap-anywhere has-checked:border-ink has-checked:bg-ink has-checked:text-white has-focus-visible:outline-2 lg:min-h-9"
        >
          <input
            type="radio"
            name={grupo}
            checked={elegida === opcion.id}
            onChange={() => onElegir(opcion.id)}
            // Invisible y encima de toda la opción: el toque cae en el radio.
            className="absolute inset-0 cursor-pointer appearance-none rounded-lg"
          />
          {opcion.nombre}
        </label>
      ))}
    </fieldset>
  );
}
