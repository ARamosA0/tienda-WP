import { soles } from "./precio";

// Los tipos de envío, como los guarda la base (envios_tipo) y como los ven el dueño y el cliente, en orden.
export const TIPOS_DE_ENVIO = [
  { tipo: "delivery", nombre: "Delivery" },
  { tipo: "recojo", nombre: "Recojo en tienda" },
  { tipo: "agencia", nombre: "Agencia" },
] as const;

export type TipoDeEnvio = (typeof TIPOS_DE_ENVIO)[number]["tipo"];

export type Envio = { tipo: TipoDeEnvio; costo_centimos: number; se_suma: boolean; direccion: string | null };

export const nombreDeEnvio = (tipo: TipoDeEnvio) => TIPOS_DE_ENVIO.find((envio) => envio.tipo === tipo)!.nombre;

export const costoDe = ({ costo_centimos, se_suma }: Envio) =>
  !costo_centimos ? "sin costo" : `${soles(costo_centimos)}, ${se_suma ? "se suma a tu pedido" : "lo pagas al recibirlo"}`;

// La respuesta al carrito cuando la tienda ofrece envíos: un botón por tipo, con su costo en el texto. El id
// del botón lleva el pedido y el tipo (hasta 256 caracteres; el título, hasta 20).
export function preguntaDeEnvio(pedidoId: number, envios: Envio[]) {
  const ofrecidos = TIPOS_DE_ENVIO.flatMap(({ tipo, nombre }) => {
    const envio = envios.find((envio) => envio.tipo === tipo);
    return envio ? [{ ...envio, nombre }] : [];
  });
  return {
    type: "interactive",
    interactive: {
      type: "button",
      body: {
        text: [
          "¡Gracias! Recibimos tu pedido. ¿Cómo quieres recibirlo?",
          "",
          ...ofrecidos.map((envio) => `${envio.nombre}: ${costoDe(envio)}.`),
        ].join("\n"),
      },
      action: {
        buttons: ofrecidos.map(({ tipo, nombre }) => ({
          type: "reply",
          reply: { id: `envio:${pedidoId}:${tipo}`, title: nombre },
        })),
      },
    },
  };
}

// La respuesta cuando el cliente elige su envío con un botón: un botón que abre el formulario de sus datos
// (enlace). El texto del botón tiene hasta 20 caracteres.
export function confirmacionDeEnvio(envio: Envio, enlace: string) {
  const recojo = envio.tipo === "recojo" ? ` Lo recoges en: ${envio.direccion}.` : "";
  return {
    type: "interactive",
    interactive: {
      type: "cta_url",
      body: {
        text: `Listo, elegiste ${nombreDeEnvio(envio.tipo)}: ${costoDe(envio)}.${recojo} Para terminar, toca el botón y déjanos tus datos de envío.`,
      },
      action: { name: "cta_url", parameters: { display_text: "Dejar mis datos", url: enlace } },
    },
  };
}
