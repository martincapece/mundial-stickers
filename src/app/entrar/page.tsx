import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Entrar" };

export default async function LoginPage({ searchParams }: PageProps<"/entrar">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/";
  if (await getViewer()) redirect(next);
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-5 py-10">
      <Link href="/" className="mb-8 text-center">
        <div className="text-5xl">🏆</div>
        <div className="display mt-3 text-4xl">
          Mundial <span className="text-gold">PDM</span>
        </div>
        <div className="mt-1 text-sm text-muted">Entrá para votar</div>
      </Link>
      <div className="card p-5">
        <LoginForm next={next} />
      </div>
      <p className="mt-6 text-center text-xs text-faint">
        ¿No tenés usuario o te olvidaste la contraseña? Pedile al admin un link de invitación.
      </p>
      <Link href="/" className="mt-4 text-center text-sm font-semibold text-muted hover:text-ink">
        ← Ver el torneo sin entrar
      </Link>
    </main>
  );
}
