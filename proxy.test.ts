import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { proxy } from "./proxy";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://supabase.prueba");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "clave-publica");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const parte = (datos: object) => Buffer.from(JSON.stringify(datos)).toString("base64url");
const SESION_VENCIDA = {
  access_token: `${parte({ alg: "HS256", typ: "JWT" })}.${parte({ sub: "dueno", exp: 1 })}.firm`,
  refresh_token: "token-viejo",
  token_type: "bearer",
  expires_in: 3600,
  expires_at: 1,
  user: { id: "dueno" },
};

// Visita el panel con una sesión vencida, que hay que renovar en Supabase.
function visitarPanel(sesion: object | null) {
  const request = new NextRequest("http://localhost:3000/panel");
  if (sesion) request.cookies.set("sb-supabase-auth-token", `base64-${parte(sesion)}`);
  return proxy(request);
}

test("sin sesión, el panel lleva a 'Entrar'", async () => {
  const respuesta = await visitarPanel(null);

  expect(respuesta.headers.get("location")).toBe("http://localhost:3000/entrar");
});

test("si la sesión terminó, lleva a 'Entrar' y borra la cookie de la sesión", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({ code: "refresh_token_not_found", message: "Invalid Refresh Token" }, { status: 400 }),
  );

  const respuesta = await visitarPanel(SESION_VENCIDA);

  expect(respuesta.headers.get("location")).toBe("http://localhost:3000/entrar");
  expect(respuesta.cookies.get("sb-supabase-auth-token")).toMatchObject({ value: "", maxAge: 0 });
});

test("si Supabase falla un momento al revisar la sesión, no manda al dueño a 'Entrar' y guarda la sesión renovada", async () => {
  const renovada = {
    ...SESION_VENCIDA,
    access_token: `${parte({ alg: "HS256", typ: "JWT" })}.${parte({ sub: "dueno", exp: 4102444800 })}.firm`,
    refresh_token: "token-nuevo",
    expires_at: 4102444800,
  };
  // Renueva la sesión, pero después no responde al comprobarla.
  vi.stubGlobal("fetch", async (url: string | URL | Request) =>
    String(url).includes("/token") ? Response.json(renovada) : new Response(null, { status: 503 }),
  );

  const respuesta = await visitarPanel(SESION_VENCIDA);

  expect(respuesta.headers.get("location")).toBeNull();
  const cookie = respuesta.cookies.get("sb-supabase-auth-token")!.value;
  expect(Buffer.from(cookie.replace("base64-", ""), "base64url").toString()).toContain("token-nuevo");
});
