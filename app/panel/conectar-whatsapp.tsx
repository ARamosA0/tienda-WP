"use client";

import { useId, useRef, useState, useTransition } from "react";
import { avisoDeFalla } from "@/lib/supabase/navegador";
import { conectarWhatsapp } from "./acciones";

// Lo que se usa del SDK de Facebook, que se carga al abrir el diálogo.
type SdkDeFacebook = {
  init(opciones: object): void;
  login(alTerminar: (respuesta: { authResponse?: { code?: string } | null }) => void, opciones: object): void;
};
declare global {
  interface Window {
    FB?: SdkDeFacebook;
    fbAsyncInit?: () => void;
  }
}

// Botón "Conectar WhatsApp": avisa qué cambia en la app del dueño y abre el registro de Meta (Embedded Signup).
export function ConectarWhatsapp() {
  const idTitulo = useId();
  const dialogo = useRef<HTMLDialogElement>(null);
  const [sdkListo, setSdkListo] = useState(false);
  const [conectando, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function abrir() {
    dialogo.current?.showModal();
    if (window.FB) return setSdkListo(true);
    window.fbAsyncInit = () => {
      window.FB!.init({ appId: process.env.NEXT_PUBLIC_META_APP_ID, autoLogAppEvents: true, xfbml: false, version: "v27.0" });
      setSdkListo(true);
    };
    const sdk = document.createElement("script");
    sdk.src = "https://connect.facebook.net/en_US/sdk.js";
    sdk.async = true;
    sdk.crossOrigin = "anonymous";
    document.body.append(sdk);
  }

  // Meta avisa el final del registro por dos lados: un evento con la cuenta (waba_id) y la respuesta de
  // FB.login con el código. Llegan en cualquier orden: se conecta cuando están los dos.
  function continuar() {
    setError(null);
    let wabaId: string | undefined;
    let codigo: string | undefined;
    let aviso: string | undefined;
    let respondio = false;
    const alTerminar = (mensaje?: string) => {
      window.removeEventListener("message", alRecibir);
      if (mensaje) setError(mensaje);
      else {
        startTransition(async () =>
          setError(
            await conectarWhatsapp(codigo!, wabaId!).catch((falla) => avisoDeFalla(falla, "conectar tu WhatsApp")),
          ),
        );
      }
    };
    const revisar = () => {
      if (aviso) alTerminar(aviso);
      else if (wabaId && codigo) alTerminar();
      else if (respondio && !codigo) alTerminar(CANCELADO);
    };
    function alRecibir(evento: MessageEvent) {
      if (!/^https:\/\/([\w-]+\.)*facebook\.com$/.test(evento.origin)) return;
      const datos = leerJson(evento.data);
      if (datos?.type !== "WA_EMBEDDED_SIGNUP") return;
      if (datos.event === "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING") wabaId = datos.data?.waba_id;
      // FINISH es el final del registro de un número que no está en la app WhatsApp Business.
      else if (datos.event === "FINISH") aviso = NO_ESTA_EN_LA_APP;
      else if (datos.event === "CANCEL") aviso = CANCELADO;
      else if (datos.event === "ERROR") {
        console.error("Registro de Meta:", datos.data);
        aviso = "Meta no pudo terminar el registro. Tu WhatsApp no se conectó: intenta de nuevo.";
      }
      revisar();
    }
    window.addEventListener("message", alRecibir);
    // El SDK no acepta una función async aquí.
    window.FB!.login((respuesta) => {
      respondio = true;
      codigo = respuesta.authResponse?.code;
      revisar();
    }, {
      config_id: process.env.NEXT_PUBLIC_META_CONFIG_ID,
      response_type: "code",
      override_default_response_type: true,
      // Coexistencia: el número sigue en la app WhatsApp Business del dueño.
      extras: { setup: {}, featureType: "whatsapp_business_app_onboarding", sessionInfoVersion: "3" },
    });
  }

  return (
    <>
      <button
        onClick={abrir}
        className="h-11 shrink-0 rounded-lg border border-line px-3 text-sm font-medium hover:border-ink"
      >
        Conectar WhatsApp
      </button>
      <dialog
        ref={dialogo}
        aria-labelledby={idTitulo}
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-xl p-6 backdrop:bg-ink/40"
      >
        <h2 id={idTitulo} className="text-lg font-semibold">
          Conectar WhatsApp
        </h2>
        <p className="mt-4 text-sm">
          Conecta el número que usas en tu app WhatsApp Business, para que tu tienda responda en automático. Vas a
          seguir chateando desde tu app, pero en ella dejan de funcionar el catálogo, los pedidos, los mensajes de
          bienvenida y de ausencia, las respuestas rápidas y las etiquetas.
        </p>
        {error && (
          <p role="alert" className="mt-4 text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="mt-6 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => dialogo.current?.close()}
            className="h-12 rounded-lg border border-line font-medium hover:border-ink"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!sdkListo || conectando}
            onClick={continuar}
            className="h-12 rounded-lg bg-ink font-semibold text-white hover:bg-ink/90 disabled:opacity-50"
          >
            Continuar con Meta
          </button>
        </div>
      </dialog>
    </>
  );
}

const CANCELADO = "Cerraste el registro de Meta antes de terminar. Tu WhatsApp no se conectó.";
const NO_ESTA_EN_LA_APP =
  "Ese número no está en la app WhatsApp Business. Conecta el número que usas en tu app WhatsApp Business.";

// Otras ventanas también mandan mensajes, y no siempre en JSON.
function leerJson(texto: unknown) {
  try {
    return typeof texto === "string" ? JSON.parse(texto) : null;
  } catch {
    return null;
  }
}
