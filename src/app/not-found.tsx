import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col items-center justify-center px-5 text-center">
      <div className="text-6xl">🟥</div>
      <h1 className="display mt-4 text-4xl">Fuera de juego</h1>
      <p className="mt-2 text-sm text-muted">Esta página no existe (o todavía no está publicada).</p>
      <Link href="/" className="btn-primary mt-6">
        Volver al inicio
      </Link>
    </main>
  );
}
