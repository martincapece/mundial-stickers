import type { Metadata } from "next";
import Link from "next/link";
import { findInvite } from "@/server/people";
import { InviteForm } from "./invite-form";

export const metadata: Metadata = { title: "Invitación" };

export default async function InvitePage({ params }: PageProps<"/invitacion/[token]">) {
  const { token } = await params;
  const person = await findInvite(token);
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-5 py-10">
      <div className="mb-8 text-center">
        <div className="text-5xl">🏆</div>
        <div className="display mt-3 text-4xl">
          Mundial <span className="text-gold">PDM</span>
        </div>
      </div>
      {person ? (
        <div className="card p-5">
          <h1 className="display mb-1 text-2xl">¡Hola, {person.displayName}!</h1>
          <p className="mb-5 text-sm text-muted">Elegí tu contraseña y listo: la sesión queda abierta en este celular.</p>
          <InviteForm token={token} username={person.username!} />
        </div>
      ) : (
        <div className="card p-6 text-center">
          <div className="text-4xl">⌛</div>
          <h1 className="display mt-2 text-2xl">Link vencido</h1>
          <p className="mt-2 text-sm text-muted">Este link ya se usó o venció. Pedile uno nuevo al admin.</p>
          <Link href="/entrar" className="btn-ghost mt-4">
            Ya tengo contraseña
          </Link>
        </div>
      )}
    </main>
  );
}
