"use client";

import { useRef, useState } from "react";

type Fila = { clave: number; nombre: string; precio: string; descripcion: string };
type Variante = Fila & { subvariantes: Fila[] };

const claseCampo = "h-12 w-full rounded-lg border border-line px-3 text-base focus:border-ink";
const claseBoton =
  "h-11 self-start rounded-lg border border-line px-3 text-sm font-medium hover:border-ink disabled:opacity-50";

// Sección "Variantes" del diálogo del producto. Las filas viven aquí, y al formulario van todas
// juntas en el campo "variantes": [{ nombre, precio, descripcion, subvariantes: [{ nombre, precio, descripcion }] }].
export function EditorVariantes() {
  const [variantes, setVariantes] = useState<Variante[]>([]);
  // Una clave por fila, para que React no mezcle lo escrito en cada una.
  const ultimaClave = useRef(0);
  const fila = () => ({ clave: ++ultimaClave.current, nombre: "", precio: "", descripcion: "" });

  function cambiar(i: number, cambio: Partial<Variante>) {
    setVariantes((actual) => actual.map((variante, j) => (j === i ? { ...variante, ...cambio } : variante)));
  }

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1.5 text-sm font-medium">Variantes (opcional)</legend>
      <p className="-mt-1 text-sm text-muted">Sin precio, cuesta lo mismo que el producto o que su variante.</p>
      {/* La clave de cada fila también va, y el servidor la ignora. */}
      <input type="hidden" name="variantes" value={JSON.stringify(variantes)} />
      {variantes.map((variante, i) => {
        // Para los lectores de pantalla: "Agregar subvariante a Rojo".
        const deQue = variante.nombre.trim() || `la ${i + 1}.ª variante`;
        return (
          <div key={variante.clave} className="flex flex-col gap-2">
            <input
              value={variante.nombre}
              onChange={(evento) => cambiar(i, { nombre: evento.target.value })}
              placeholder="Variante"
              aria-label={`Variante ${i + 1}`}
              // Las filas aparecen cuando el dueño toca "Agregar": así sigue escribiendo.
              autoFocus
              className={claseCampo}
            />
            <PrecioYDescripcion fila={variante} deQue={deQue} onCambiar={(cambio) => cambiar(i, cambio)} />
            <div className="ml-4 flex flex-col gap-2 border-l border-line pl-4">
              {variante.subvariantes.map((subvariante, j) => {
                const cambiarSub = (cambio: Partial<Fila>) =>
                  cambiar(i, {
                    subvariantes: variante.subvariantes.map((otra, k) => (k === j ? { ...otra, ...cambio } : otra)),
                  });
                return (
                  <div key={subvariante.clave} className="flex flex-col gap-2">
                    <input
                      value={subvariante.nombre}
                      onChange={(evento) => cambiarSub({ nombre: evento.target.value })}
                      placeholder="Subvariante"
                      aria-label={`Subvariante ${j + 1} de ${deQue}`}
                      autoFocus
                      className={claseCampo}
                    />
                    <PrecioYDescripcion
                      fila={subvariante}
                      deQue={subvariante.nombre.trim() || `la ${j + 1}.ª subvariante de ${deQue}`}
                      onCambiar={cambiarSub}
                    />
                  </div>
                );
              })}
              <button
                type="button"
                onClick={() => cambiar(i, { subvariantes: [...variante.subvariantes, fila()] })}
                aria-label={`Agregar subvariante a ${deQue}`}
                className={claseBoton}
              >
                Agregar subvariante
              </button>
            </div>
          </div>
        );
      })}
      <button
        type="button"
        onClick={() => setVariantes([...variantes, { ...fila(), subvariantes: [] }])}
        className={claseBoton}
      >
        Agregar variante
      </button>
    </fieldset>
  );
}

// Precio y descripción de una variante o subvariante, opcionales los dos.
function PrecioYDescripcion({
  fila,
  deQue,
  onCambiar,
}: {
  fila: Fila;
  deQue: string;
  onCambiar: (cambio: Partial<Fila>) => void;
}) {
  return (
    <div className="grid grid-cols-[7rem_1fr] gap-2">
      <input
        value={fila.precio}
        onChange={(evento) => onCambiar({ precio: evento.target.value })}
        inputMode="decimal"
        placeholder="Precio"
        aria-label={`Precio de ${deQue}`}
        className={claseCampo}
      />
      <input
        value={fila.descripcion}
        onChange={(evento) => onCambiar({ descripcion: evento.target.value })}
        placeholder="Descripción"
        aria-label={`Descripción de ${deQue}`}
        className={claseCampo}
      />
    </div>
  );
}
