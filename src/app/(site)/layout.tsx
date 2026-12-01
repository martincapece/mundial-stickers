import { BottomBar, TopBar } from "@/components/nav";
import { getViewer } from "@/lib/auth";
import { cachedFeaturedTournament, cachedPendingCount } from "@/server/cached";

export default async function SiteLayout({ children }: LayoutProps<"/">) {
  const [viewer, featured] = await Promise.all([getViewer(), cachedFeaturedTournament()]);
  const playable = featured && featured.kind !== "historical_photo" ? featured : null;
  const pending = viewer && playable ? await cachedPendingCount(viewer.id, playable.id) : 0;
  const bracketHref = playable ? `/mundial/${playable.slug}` : null;
  return (
    <>
      <TopBar
        viewer={viewer && { displayName: viewer.displayName, avatarColor: viewer.avatarColor, avatarEmoji: viewer.avatarEmoji, isAdmin: viewer.isAdmin }}
        bracketHref={bracketHref}
        pendingCount={pending}
      />
      <main className="mx-auto max-w-5xl px-4 pb-28 pt-6 md:pb-16">{children}</main>
      <BottomBar bracketHref={bracketHref} pendingCount={pending} />
    </>
  );
}
