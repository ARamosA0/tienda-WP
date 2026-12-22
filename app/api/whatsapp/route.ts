import type { NextRequest } from "next/server";
import { INICIO_DEL_CARRITO, leerCodigo, lineasDelPedido, type Producto } from "@/lib/carrito";
import { firmaValida } from "@/lib/firma";
import { confirmacionDeEnvio, preguntaDeEnvio, type Envio } from "@/lib/envio";
import { createHash } from "node:crypto";
import { descargarMedio, enviarMensaje, esPasajero } from "@/lib/meta";
import { clienteAdmin } from "@/lib/supabase/admin";

// Avisos de Meta (webhooks) para los números de WhatsApp conectados.

// Al configurar esta dirección en la app de Meta, Meta pide que le devolvamos su challenge.
export function GET(request: NextRequest) {
  const parametros = request.nextUrl.searchParams;
  if (
    parametros.get("hub.mode") !== "subscribe" ||
    // Sin el token configurado, un token vacío sería igual a él.
    !process.env.META_VERIFY_TOKEN ||
    parametros.get("hub.verify_token") !== process.env.META_VERIFY_TOKEN
  ) {
    return new Response(null, { status: 403 });
  }
  return new Response(parametros.get("hub.challenge"));
}

// Cada aviso viene firmado con el secreto de la app. Sin una firma válida no se lee nada.
export async function POST(request: Request) {
  const cuerpo = Buffer.from(await request.arrayBuffer());
  if (!firmaValida(cuerpo, request.headers.get("x-hub-signature-256"), process.env.META_APP_SECRET)) {
    return new Response(null, { status: 401 });
  }
  const aviso = JSON.parse(cuerpo.toString());
  let fallo = false;
  for (const entrada of aviso.entry ?? []) {
    for (const { field, value } of entrada.changes ?? []) {
      // Un aviso junta cambios de varias tiendas: uno que falla no frena los demás.
      try {
        if (field === "messages") await atenderMensajes(value, new URL(request.url).origin);
        if (field === "account_update" && EVENTOS_DE_CUENTA.has(value?.event)) await avisoDeCuenta(entrada, value);
      } catch (falla) {
        console.error(falla);
        fallo = true;
      }
    }
  }
  // Con un error, Meta reintenta todo el aviso: lo que ya se hizo no se repite.
  return new Response(null, { status: fallo ? 500 : 200 });
}

async function avisoDeCuenta(entrada: { id: string; time?: number }, value: { event: string; waba_info?: { waba_id: string } }) {
  const { error } = await clienteAdmin().rpc("aviso_de_cuenta_whatsapp", {
    // PARTNER_REMOVED trae la cuenta en waba_info, y su entrada.id es el portafolio. En los otros, entrada.id
    // es la cuenta.
    cuenta: String(value.waba_info?.waba_id ?? entrada.id),
    evento: value.event,
    aviso_en: new Date((entrada.time ?? Date.now() / 1000) * 1000).toISOString(),
  });
  if (error) throw error;
}

type Mensaje = {
  id: string;
  from?: string;
  from_user_id: string;
  type: string;
  text?: { body?: string };
  interactive?: { type: string; button_reply?: { id: string } };
  image?: Medio;
  document?: Medio;
};

type Medio = { id: string; mime_type: string };

// Lo que se acepta como comprobante de un pago manual, con la extensión de su archivo.
const COMPROBANTES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};
const MAXIMO_COMPROBANTE = 10 * 1024 * 1024;
const COMPROBANTE_RECIBIDO = "Recibimos tu comprobante. La tienda lo revisa y te confirma por aquí.";

type Contacto = { wa_id?: string; user_id?: string; profile?: { name?: string } };

// Crea el pedido de cada carrito que llega al número de una tienda y le responde al cliente, y anota el envío
// que el cliente elige con un botón. Los demás mensajes los contesta el dueño desde su app.
// origen: el de la plataforma, para los enlaces que se mandan al cliente.
async function atenderMensajes(
  value: { metadata?: { phone_number_id?: string }; contacts?: Contacto[]; messages?: Mensaje[] },
  origen: string,
) {
  const mensajes = value.messages ?? [];
  const carritos = mensajes.filter(
    (mensaje) => mensaje.type === "text" && mensaje.text?.body?.split("\n")[0] === INICIO_DEL_CARRITO,
  );
  // El id del botón es "envio:<pedido>:<tipo>" (preguntaDeEnvio).
  const toques = mensajes.flatMap((mensaje) => {
    const id = mensaje.interactive?.type === "button_reply" ? mensaje.interactive.button_reply?.id : undefined;
    const partes = /^envio:(\d+):(delivery|recojo|agencia)$/.exec(id ?? "");
    return partes ? [{ mensaje, pedido: Number(partes[1]), tipo: partes[2] }] : [];
  });
  const comprobantes = mensajes.flatMap((mensaje) => {
    const medio = mensaje.type === "image" ? mensaje.image : mensaje.type === "document" ? mensaje.document : undefined;
    return medio && COMPROBANTES[medio.mime_type] ? [{ mensaje, medio }] : [];
  });
  if (!carritos.length && !toques.length && !comprobantes.length) return;
  const admin = clienteAdmin();
  const numeroId = String(value.metadata?.phone_number_id);
  const { data: conexion, error } = await admin
    .from("conexiones_whatsapp")
    .select("tienda_id, tiendas (slug, modos_del_chat (modo))")
    .eq("numero_id", numeroId)
    // Pendiente, Meta todavía no terminó de conectarla. Desconectada, el dueño ya no la usa con la plataforma.
    .eq("estado", "conectado")
    .maybeSingle();
  if (error) throw error;
  if (!conexion) return;
  const { data: token, error: errorDelToken } = await admin.rpc("token_de_whatsapp", { en_tienda: conexion.tienda_id });
  if (errorDelToken) throw errorDelToken;
  const tiendaId = conexion.tienda_id;
  const clienteDe = (mensaje: Mensaje) => mensaje.from_user_id ?? mensaje.from;

  // Meta puede mandar el mismo aviso más de una vez: se responde una sola. conLimite: cuenta para el límite de
  // una respuesta cada 10 minutos por cliente.
  async function responder(mensaje: Mensaje, respuesta: { type: string; [campo: string]: unknown }, conLimite: boolean) {
    const { data: toma, error: errorAlTomar } = await admin.rpc("tomar_respuesta_automatica", {
      mensaje: String(mensaje.id),
      en_tienda: tiendaId,
      de_cliente: clienteDe(mensaje),
      con_limite: conLimite,
    });
    if (errorAlTomar) throw errorAlTomar;
    if (toma === "respondido" || toma === "limite") return;
    // Si ese intento falla, Meta tiene que volver a mandar el aviso.
    if (toma === "respondiendo") throw new Error(`Otro intento está respondiendo el mensaje ${mensaje.id}`);
    try {
      // Si el cliente usa un nombre de usuario, Meta puede no mandar su número: queda su id de usuario.
      const para = mensaje.from ? { to: mensaje.from } : { recipient: mensaje.from_user_id };
      await enviarMensaje(numeroId, token, para, respuesta);
    } catch (falla) {
      // Sin el id guardado, se responde cuando Meta reintente el aviso: lo reintenta si la ruta da error.
      const { error } = await admin.from("respuestas_automaticas").delete().eq("mensaje_id", String(mensaje.id));
      if (error) console.error(error);
      // Reintentar no la arregla (por ejemplo, pasaron 24 horas desde el mensaje del cliente).
      if (!esPasajero(falla)) {
        console.error(falla);
        return;
      }
      throw falla;
    }
    const { error: errorAlMarcar } = await admin
      .from("respuestas_automaticas")
      .update({ enviada: true })
      .eq("mensaje_id", String(mensaje.id));
    // Sin error: la respuesta ya salió, y un reintento de Meta la mandaría otra vez.
    if (errorAlMarcar) console.error(errorAlMarcar);
  }

  const { slug, modos_del_chat } = conexion.tiendas as unknown as { slug: string; modos_del_chat: { modo: string } | null };
  // En manual, el dueño sigue la conversación desde su app: solo se responde el carrito.
  const manual = modos_del_chat?.modo === "manual";
  let productos: Producto[] | undefined;
  let envios: Envio[] | undefined;
  for (const mensaje of carritos) {
    let pedido: number | null = null;
    // Antes de responder: si falla, Meta reintenta el aviso y el pedido no se pierde.
    const codigo = leerCodigo(mensaje.text!.body!);
    if (codigo.length) {
      productos ??= await productosDe(slug);
      const lineas = lineasDelPedido(codigo, productos);
      const contacto = value.contacts?.find(
        (contacto) => contacto.user_id === mensaje.from_user_id || (mensaje.from && contacto.wa_id === mensaje.from),
      );
      const { data, error } = lineas.length
        ? await admin.rpc("crear_pedido", {
            en_tienda: tiendaId,
            mensaje: String(mensaje.id),
            nombre: contacto?.profile?.name ?? "",
            telefono: mensaje.from ?? null,
            cliente: clienteDe(mensaje),
            lineas,
          })
        : { data: null, error: null };
      if (error) throw error;
      pedido = data;
    }
    if (pedido && !manual) envios ??= await enviosDe(tiendaId);
    // Con envíos, la respuesta pregunta cuál quiere el cliente. Sin pedido, no hay a qué anotarlo.
    const respuesta =
      pedido && envios?.length ? preguntaDeEnvio(pedido, envios) : { type: "text", text: { body: RESPUESTA } };
    // Un carrito que crea su pedido siempre se responde: sin los botones, el pedido no avanza. El límite es para
    // los textos que empiezan como el carrito y no crean nada.
    await responder(mensaje, respuesta, !pedido);
  }
  for (const { mensaje, pedido, tipo } of manual ? [] : toques) {
    const { data: elegido, error } = await admin.rpc("elegir_envio", {
      pedido,
      en_tienda: tiendaId,
      de_cliente: clienteDe(mensaje),
      tipo_elegido: tipo,
      mensaje: String(mensaje.id),
    });
    if (error) throw error;
    // Sin envío anotado (otro toque ya eligió, o el pedido no es de este cliente): no se responde.
    if (elegido) await responder(mensaje, confirmacionDeEnvio(elegido, `${origen}/${slug}/datos/${elegido.enlace}`), false);
  }
  for (const { mensaje, medio } of manual ? [] : comprobantes) {
    // Va al pedido por pagar a mano más reciente del cliente. Sin uno, es un archivo más del chat.
    const { data: pedido, error } = await admin
      .from("pedidos")
      .select("id")
      .eq("tienda_id", tiendaId)
      .eq("cliente_id", clienteDe(mensaje))
      .eq("estado", "falta_pago")
      .eq("forma_de_pago", "manual")
      .order("numero", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    if (!pedido) continue;
    // Meta puede repetir el aviso: el archivo ya guardado no se descarga otra vez.
    const { data: guardado, error: errorAlBuscar } = await admin
      .from("comprobantes")
      .select("mensaje_id")
      .eq("mensaje_id", String(mensaje.id))
      .maybeSingle();
    if (errorAlBuscar) throw errorAlBuscar;
    if (!guardado) {
      let archivo: Uint8Array | null;
      try {
        archivo = await descargarMedio(medio.id, numeroId, token, MAXIMO_COMPROBANTE);
      } catch (falla) {
        // Si se arregla reintentando, Meta vuelve a mandar el aviso. Si no (por ejemplo, el cliente borró el
        // archivo), el dueño lo ve en su app.
        if (esPasajero(falla)) throw falla;
        console.error(falla);
        continue;
      }
      if (!archivo) {
        // El dueño lo ve en su app.
        console.error(`El comprobante del mensaje ${mensaje.id} pesa más de ${MAXIMO_COMPROBANTE} bytes: no se adjunta`);
        continue;
      }
      // El id del mensaje puede traer caracteres que no van en una ruta. El mismo mensaje da la misma ruta.
      const nombre = createHash("sha256").update(String(mensaje.id)).digest("hex").slice(0, 32);
      const ruta = `${tiendaId}/${pedido.id}-${nombre}.${COMPROBANTES[medio.mime_type]}`;
      const { error: errorAlSubir } = await admin.storage
        .from("comprobantes")
        .upload(ruta, archivo, { contentType: medio.mime_type, upsert: true });
      if (errorAlSubir) throw errorAlSubir;
      const { error: errorAlGuardar } = await admin
        .from("comprobantes")
        .insert({ mensaje_id: String(mensaje.id), pedido_id: pedido.id, ruta });
      // 23505: otro intento lo guardó en ese momento.
      if (errorAlGuardar && errorAlGuardar.code !== "23505") throw errorAlGuardar;
    }
    await responder(mensaje, { type: "text", text: { body: COMPROBANTE_RECIBIDO } }, false);
  }
}

async function enviosDe(tiendaId: number): Promise<Envio[]> {
  const { data, error } = await clienteAdmin()
    .from("envios")
    .select("tipo, costo_centimos, se_suma, direccion")
    .eq("tienda_id", tiendaId);
  if (error) throw error;
  return data as Envio[];
}

// Los productos activos de la tienda, con sus precios y descuentos de hoy: los mismos que ve el cliente.
async function productosDe(slug: string): Promise<Producto[]> {
  const { data, error } = await clienteAdmin().rpc("catalogo", { slug_tienda: slug });
  if (error) throw error;
  return data.productos;
}

const RESPUESTA = "¡Gracias! Recibimos tu pedido. Te escribimos pronto por aquí para coordinar el envío y el pago.";

// Los que cambian el estado de la conexión (aviso_de_cuenta_whatsapp, en la base).
const EVENTOS_DE_CUENTA = new Set(["PARTNER_REMOVED", "ACCOUNT_OFFBOARDED", "ACCOUNT_RECONNECTED"]);
