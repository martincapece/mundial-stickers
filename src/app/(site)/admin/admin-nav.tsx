"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/admin", label: "Panel", exact: true },
  { href: "/admin/ediciones", label: "Ediciones" },
  { href: "/admin/stickers", label: "Stickers" },
  { href: "/admin/personas", label: "Personas" },
  { href: "/admin/auditoria", label: "Auditoría" },
];

export function AdminNav() {
  const path = usePathname();
  return (
    <div className="no-scrollbar -mx-4 mb-6 flex gap-1 overflow-x-auto border-b border-line px-4">
      {LINKS.map((l) => {
        const on = l.exact ? path === l.href : path.startsWith(l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            className={`shrink-0 border-b-2 px-3 py-2.5 text-sm font-medium transition ${
              on ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {l.label}
          </Link>
        );
      })}
    </div>
  );
}
