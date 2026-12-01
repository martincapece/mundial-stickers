import { LogOut } from "lucide-react";
import type { Metadata } from "next";
import { logoutAction } from "@/app/actions/auth";
import { PageHeader } from "@/components/ui";
import { requireViewer } from "@/lib/auth";
import { PasswordForm, ProfileForm } from "./forms";

export const metadata: Metadata = { title: "Perfil" };

export default async function ProfilePage() {
  const viewer = await requireViewer("/perfil");
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader kicker={`@${viewer.username}`} title="Tu perfil" />
      <div className="space-y-5">
        <section className="card p-5">
          <ProfileForm name={viewer.displayName} emoji={viewer.avatarEmoji} color={viewer.avatarColor} />
        </section>
        <section className="card p-5">
          <h2 className="display mb-3 text-xl">Contraseña</h2>
          <PasswordForm />
        </section>
        <form action={logoutAction}>
          <button className="btn-danger w-full">
            <LogOut className="h-4 w-4" /> Cerrar sesión en este dispositivo
          </button>
        </form>
      </div>
    </div>
  );
}
