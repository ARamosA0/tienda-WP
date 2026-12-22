// Los estados de un pedido, como los guarda la base (pedidos_estado) y como los ve el dueño, en orden.
export const ESTADOS = {
  reservado: "Reservado",
  falta_pago: "Falta pago",
  pagado: "Pagado",
  por_enviar: "Por enviar",
  enviado: "Enviado",
  entregado: "Entregado",
  cancelado: "Cancelado",
} as const;

export type Estado = keyof typeof ESTADOS;

// La fecha y la hora en Lima, como "21/12/2026, 16:52".
export const fechaEnLima = (fecha: string) =>
  new Intl.DateTimeFormat("es-PE", {
    timeZone: "America/Lima",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(fecha));

// Lo que paga el cliente por el pedido: los productos, y el envío si se suma.
export const totalAPagar = (pedido: { total_centimos: number; envio_centimos: number | null; envio_se_suma: boolean | null }) =>
  pedido.total_centimos + (pedido.envio_se_suma ? (pedido.envio_centimos ?? 0) : 0);

export const DOCUMENTOS = { dni: "DNI", ce: "Carnet de extranjería" } as const;
export type TipoDeDocumento = keyof typeof DOCUMENTOS;

export const FORMAS_DE_PAGO = { mercado_pago: "Mercado Pago", manual: "Pago manual" } as const;
export type FormaDePago = keyof typeof FORMAS_DE_PAGO;
