"use client";

import { Crown, Home, Shield, Swords, Trophy, Vote } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "./theme-toggle";
import { Avatar } from "./ui";

type NavViewer = { displayName: string; avatarColor: string; avatarEmoji: string | null; isAdmin: boolean } | null;

const items = (bracketHref: string | null) =>
  [
    { href: "/", label: "Inicio", icon: Home, exact: true },
    { href: "/votar", label: "Votar", icon: Vote },
    bracketHref ? { href: bracketHref, label: "Bracket", icon: Swords } : null,
    { href: "/historico", label: "Historia", icon: Trophy },
    { href: "/hall-of-fame", label: "Fama", icon: Crown },
  ].filter((x): x is NonNullable<typeof x> => x !== null);

export function TopBar({ viewer, bracketHref, pendingCount }: { viewer: NavViewer; bracketHref: string | null; pendingCount: number }) {
  const path = usePathname();
  const active = (href: string, exact?: boolean) => (exact ? path === href : path === href || path.startsWith(href + "/"));
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4">
        <Link href="/" className="flex min-w-0 items-center gap-2">
          <span className="display truncate text-[15px]">Mundial PDM</span>
        </Link>
        <nav className="ml-6 hidden items-center gap-1 md:flex">
          {items(bracketHref).map((it) => (
            <Link
              key={it.href}
              href={it.href}
              className={`relative rounded-lg px-3 py-2 text-sm font-medium transition ${
                active(it.href, it.exact) ? "bg-surface-2 text-ink" : "text-muted hover:text-ink"
              }`}
            >
              {it.label}
              {it.href === "/votar" && pendingCount > 0 && (
                <span className="ml-1.5 rounded-full bg-sun px-1.5 py-0.5 text-[10px] font-black text-on-sun">{pendingCount}</span>
              )}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          {viewer?.isAdmin && (
            <Link
              href="/admin"
              className={`btn min-h-9 px-3 py-1.5 ${path.startsWith("/admin") ? "bg-ink text-bg" : "border border-line text-muted hover:text-ink"}`}
            >
              <Shield className="h-4 w-4" /> <span className="hidden sm:inline">Admin</span>
            </Link>
          )}
          {viewer ? (
            <Link href="/perfil" className="rounded-full" title={viewer.displayName}>
              <Avatar name={viewer.displayName} color={viewer.avatarColor} emoji={viewer.avatarEmoji} size={34} />
            </Link>
          ) : (
            <Link href={`/entrar?next=${encodeURIComponent(path)}`} className="btn-primary min-h-9 px-3 py-1.5">
              Entrar
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

export function BottomBar({ bracketHref, pendingCount }: { bracketHref: string | null; pendingCount: number }) {
  const path = usePathname();
  const active = (href: string, exact?: boolean) => (exact ? path === href : path === href || path.startsWith(href + "/"));
  return (
    <nav className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 rounded-[22px] border border-line bg-surface/95 shadow-[0_8px_24px_rgb(19_32_59/0.12)] backdrop-blur md:hidden">
      <div className="mx-auto flex max-w-lg px-1">
        {items(bracketHref).map((it) => {
          const on = active(it.href, it.exact);
          const Icon = it.icon;
          return (
            <Link
              key={it.href}
              href={it.href}
              className={`relative flex flex-1 flex-col items-center gap-0.5 py-2.5 text-xs font-medium ${on ? "text-ink" : "text-faint"}`}
            >
              <Icon className={`h-5 w-5 ${on ? "text-accent" : ""}`} />
              {it.label}
              {on && <span className="absolute bottom-1 h-1 w-1 rounded-full bg-accent" aria-hidden />}
              {it.href === "/votar" && pendingCount > 0 && (
                <span className="absolute right-[22%] top-1 min-w-4 rounded-full bg-sun px-1 text-center text-[10px] font-black leading-4 text-on-sun">
                  {pendingCount}
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
