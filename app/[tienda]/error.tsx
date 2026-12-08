"use client";

export default function ErrorAlCargarTienda({ retry }: { retry: () => void }) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6">
      <h1 className="text-2xl font-semibold">No pudimos cargar la tienda</h1>
      <p className="mt-2 text-muted">Es un problema nuestro, no del link. Intenta de nuevo en un momento.</p>
      <button
        onClick={() => retry()}
        className="mt-6 h-12 rounded-lg bg-accent px-6 font-semibold text-white hover:bg-accent/90"
      >
        Intentar de nuevo
      </button>
    </main>
  );
}
