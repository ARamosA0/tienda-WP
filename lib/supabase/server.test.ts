import { afterEach, expect, test, vi } from "vitest";
import { clienteSupabase } from "./server";

const parte = (datos: object) => Buffer.from(JSON.stringify(datos)).toString("base64url");
const sesion = (refresh_token: string, vence: number) => ({
  access_token: `${parte({ alg: "HS256", typ: "JWT" })}.${parte({ sub: "dueno", exp: vence })}.firm`,
  refresh_token,
  token_type: "bearer",
  expires_in: 3600,
  expires_at: vence,
  user: { id: "dueno" },
});

vi.mock("next/cache", () => ({ io: async () => {} }));
// Como en una página: Next.js deja leer las cookies, pero no cambiarlas.
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [{ name: "sb-supabase-auth-token", value: `base64-${parte(sesion("token-viejo", 1))}` }],
    set: () => {
      throw new Error("Cookies can only be modified in a Server Action or Route Handler.");
    },
  }),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test("si la sesión se renueva mientras se arma la página, la página no falla", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://supabase.prueba");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "clave-publica");
  vi.stubGlobal("fetch", async () => Response.json(sesion("token-nuevo", 4102444800)));

  const supabase = await clienteSupabase();
  const { data } = await supabase.auth.getSession();

  expect(data.session?.refresh_token).toBe("token-nuevo");
});
