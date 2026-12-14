"use client";

// Página de error de toda la plataforma, menos el catálogo, que tiene la suya.
export default function PaginaDeError({ retry }: { retry: () => void }) {
  return (
    <main className="mx-auto w-full max-w-sm px-4 py-12">
      <h1 className="text-2xl font-semibold">Algo salió mal</h1>
      <p className="mt-2 text-muted">Revisa tu conexión e intenta de nuevo en un momento.</p>
      <button
        onClick={() => retry()}
        className="mt-6 h-12 w-full rounded-lg bg-ink font-semibold text-white hover:bg-ink/90"
      >
        Intentar de nuevo
      </button>
    </main>
  );
}
