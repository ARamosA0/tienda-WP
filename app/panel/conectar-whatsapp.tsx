"use client";

import { useId, useLayoutEffect, useRef, useState, useTransition } from "react";
import { avisoDeFalla } from "@/lib/supabase/navegador";
import { conectarWhatsapp, terminarConexion } from "./acciones";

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
  // La ventana de Meta está abierta.
  const [esperando, setEsperando] = useState(false);
  const [conectando, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  // Next conserva el panel oculto al salir, y al volver el diálogo ya no sería modal.
  useLayoutEffect(() => {
    const elemento = dialogo.current;
    return () => elemento?.close();
  }, []);

  function abrir() {
    setError(null);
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
    // Por ejemplo, un bloqueador de anuncios. Sin el script, al abrir otra vez se carga de nuevo.
    sdk.onerror = () => {
      sdk.remove();
      setError("No pudimos abrir el registro de Meta. Revisa tu conexión e intenta de nuevo.");
    };
    document.body.append(sdk);
  }

  // Meta avisa el final del registro por dos lados: eventos de la ventana, el último con la cuenta (waba_id),
  // y la respuesta de FB.login con el código. Se decide cuando responde FB.login, con el último evento:
  // el dueño puede corregir un error dentro de la ventana y terminar.
  function continuar() {
    setError(null);
    setEsperando(true);
    let ultimo: { event?: string; data?: { waba_id?: string } } | undefined;
    let codigo: string | undefined;
    let respondio = false;
    let terminado = false;
    const terminar = (mensaje?: string) => {
      if (terminado) return;
      terminado = true;
      window.removeEventListener("message", alRecibir);
      setEsperando(false);
      if (mensaje) return setError(mensaje);
      const wabaId = ultimo!.data!.waba_id!;
      startTransition(async () =>
        setError(await conectarWhatsapp(codigo!, wabaId).catch((falla) => avisoDeFalla(falla, "conectar tu WhatsApp"))),
      );
    };
    const decidir = () => {
      if (!respondio) return;
      if (ultimo?.event === "FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING" && ultimo.data?.waba_id && codigo) terminar();
      // FINISH es el final del registro de un número que no está en la app WhatsApp Business.
      else if (ultimo?.event === "FINISH") terminar(NO_ESTA_EN_LA_APP);
      else if (ultimo?.event === "ERROR") terminar(FALLO_EL_REGISTRO);
      else if (!codigo || ultimo?.event === "CANCEL") terminar(CANCELADO);
    };
    function alRecibir(evento: MessageEvent) {
      if (!/^https:\/\/([\w-]+\.)*facebook\.com$/.test(evento.origin)) return;
      const datos = leerJson(evento.data);
      if (datos?.type !== "WA_EMBEDDED_SIGNUP") return;
      if (datos.event === "ERROR") console.error("Registro de Meta:", datos.data);
      ultimo = datos;
      decidir();
    }
    window.addEventListener("message", alRecibir);
    // El SDK no acepta una función async aquí.
    window.FB!.login((respuesta) => {
      respondio = true;
      codigo = respuesta.authResponse?.code;
      decidir();
      // Los eventos llegan antes que esta respuesta: si en unos segundos no llegó el de la cuenta, no llega.
      setTimeout(() => terminar(FALLO_EL_REGISTRO), 3000);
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
            disabled={!sdkListo || esperando || conectando}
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

// Si Meta falló después de guardar la conexión: hace solo lo que falta.
export function TerminarConexion() {
  const [terminando, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        disabled={terminando}
        onClick={() =>
          startTransition(async () =>
            setError(await terminarConexion().catch((falla) => avisoDeFalla(falla, "terminar de conectar tu WhatsApp"))),
          )
        }
        className="h-11 shrink-0 rounded-lg border border-line px-3 text-sm font-medium hover:border-ink disabled:opacity-50"
      >
        Terminar la conexión
      </button>
      {error && (
        <p role="alert" className="basis-full text-sm text-red-700">
          {error}
        </p>
      )}
    </>
  );
}

const CANCELADO = "Cerraste el registro de Meta antes de terminar. Tu WhatsApp no se conectó.";
const NO_ESTA_EN_LA_APP =
  "Ese número no está en la app WhatsApp Business. Conecta el número que usas en tu app WhatsApp Business.";
const FALLO_EL_REGISTRO = "Meta no pudo terminar el registro. Tu WhatsApp no se conectó: intenta de nuevo.";

// Otras ventanas también mandan mensajes, y no siempre en JSON.
function leerJson(texto: unknown) {
  try {
    return typeof texto === "string" ? JSON.parse(texto) : null;
  } catch {
    return null;
  }
}
