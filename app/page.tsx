import Link from "next/link";

export default function Portada() {
  return (
    <main className="mx-auto w-full max-w-sm px-4 py-12">
      <h1 className="text-2xl font-semibold">Tu catálogo en un link, tus pedidos por WhatsApp</h1>
      <p className="mt-2 text-muted">
        Publica tus productos. Tus clientes arman su carrito y te lo envían por WhatsApp.
      </p>
      <Link
        href="/registro"
        className="mt-8 flex h-12 items-center justify-center rounded-lg bg-ink font-semibold text-white hover:bg-ink/90"
      >
        Crear mi tienda
      </Link>
      <Link
        href="/entrar"
        className="mt-3 flex h-12 items-center justify-center rounded-lg border border-line font-medium hover:border-ink"
      >
        Entrar
      </Link>
    </main>
  );
}
