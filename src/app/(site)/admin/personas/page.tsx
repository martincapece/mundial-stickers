import type { Metadata } from "next";
import { headers } from "next/headers";
import { PageHeader } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { listPeople } from "@/server/people";
import { NewPersonForm, PersonCard, ResetAllAccess } from "./people-admin";

export const metadata: Metadata = { title: "Personas" };

export default async function PeoplePage() {
  const admin = await requireAdmin();
  const list = await listPeople();
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const origin = `${proto}://${host}`;
  const now = new Date();
  return (
    <div>
      <PageHeader
        title="Personas"
        subtitle={`${list.filter((p) => p.active).length} integrantes activos. Cada uno entra con su link de invitación y elige su contraseña.`}
      />
      <div className="mb-6 space-y-3">
        <NewPersonForm />
        <ResetAllAccess origin={origin} />
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {list.map((p) => (
          <PersonCard
            key={p.id}
            isMe={p.id === admin.id}
            origin={origin}
            p={{
              id: p.id,
              displayName: p.displayName,
              username: p.username,
              role: p.role,
              avatarColor: p.avatarColor,
              avatarEmoji: p.avatarEmoji,
              active: p.active,
              hasPassword: Boolean(p.passwordHash),
              inviteActive: Boolean(p.inviteTokenHash && p.inviteExpiresAt && p.inviteExpiresAt > now),
            }}
          />
        ))}
      </div>
    </div>
  );
}
