import { BottomBar, TopBar } from "@/components/nav";
import { getViewer } from "@/lib/auth";
import { getFeaturedTournament } from "@/server/queries";
import { pendingVotesCount } from "@/server/viewer-data";

export default async function SiteLayout({ children }: LayoutProps<"/">) {
  const [viewer, featured] = await Promise.all([getViewer(), getFeaturedTournament()]);
  const playable = featured && featured.kind !== "historical_photo" ? featured : null;
  const pending = await pendingVotesCount(viewer, playable?.id ?? null);
  const bracketHref = playable ? `/mundial/${playable.slug}` : null;
  return (
    <>
      <TopBar
        viewer={viewer && { displayName: viewer.displayName, avatarColor: viewer.avatarColor, avatarEmoji: viewer.avatarEmoji, isAdmin: viewer.isAdmin }}
        bracketHref={bracketHref}
        pendingCount={pending}
      />
      <main className="mx-auto max-w-6xl px-4 pb-28 pt-6 md:pb-16">{children}</main>
      <BottomBar bracketHref={bracketHref} pendingCount={pending} />
    </>
  );
}
