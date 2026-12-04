import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { Avatar } from "@/components/site/avatar";
import { EmptyState } from "@/components/site/event-card";
import { ListControls } from "@/components/site/list-controls";
import { SocialIcon } from "@/components/site/social-icon";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentProfile } from "@/lib/auth/session";
import { listDirectory, type DirectoryMember } from "@/lib/profiles/queries";
import { PROFESSION_LABEL, type Profession } from "@/lib/validation/profile";

export const metadata = { title: "Paldo Gang" };

type SP = Promise<{ [k: string]: string | string[] | undefined }>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

// The design's pills. Members with "Other" or no role appear under All only.
const ROLE_PILLS = ["developer", "designer", "data_engineer", "cybersecurity", "devops", "cloud_engineer"] as const satisfies readonly Profession[];
const VIEWS: readonly (readonly [string, string])[] = [["all", "All"], ...ROLE_PILLS.map((r) => [r, PROFESSION_LABEL[r]] as const)];

export default function MembersPage({ searchParams }: { searchParams: SP }) {
  return (
    <main className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
        <h1 className="text-2xl font-semibold tracking-tight">All members</h1>
        <Suspense fallback={null}>
          <Controls searchParams={searchParams} />
        </Suspense>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Directory searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function readParams(searchParams: SP) {
  await connection();
  const sp = await searchParams;
  const v = one(sp.view);
  const view: (typeof ROLE_PILLS)[number] | "all" = (ROLE_PILLS as readonly string[]).includes(v ?? "") ? (v as (typeof ROLE_PILLS)[number]) : "all";
  const q = (one(sp.q) ?? "").slice(0, 80);
  const page = Math.min(Math.max(Number.parseInt(one(sp.page) ?? "1", 10) || 1, 1), 1000);
  return { view, q, page };
}

async function Controls({ searchParams }: { searchParams: SP }) {
  const { view, q } = await readParams(searchParams);
  return <ListControls basePath="/members" views={VIEWS} view={view} q={q} navLabel="Filter by role" searchLabel="Search members" />;
}

function pageHref(view: string, q: string, page: number) {
  const p = new URLSearchParams();
  if (view !== "all") p.set("view", view);
  if (q) p.set("q", q);
  if (page > 1) p.set("page", String(page));
  const s = p.toString();
  return s ? `/members?${s}` : "/members";
}

async function Directory({ searchParams }: { searchParams: SP }) {
  const { view, q, page } = await readParams(searchParams);
  const viewer = await getCurrentProfile();
  const { members, hasMore } = await listDirectory({
    signedIn: Boolean(viewer), profession: view === "all" ? null : view, q, page,
  });

  return (
    <>
      {!viewer && (
        <p className="text-sm text-muted-foreground">
          Only public profiles are shown.{" "}
          <a href={`/sign-in?next=${encodeURIComponent("/members")}`} className="underline">Sign in to see the whole Paldo Gang</a>.
        </p>
      )}
      {members.length === 0 ? (
        <EmptyState title={q || view !== "all" ? "No members match" : viewer ? "No members listed yet" : "No public profiles yet"} />
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {members.map((m) => <li key={m.id}><MemberCard m={m} /></li>)}
        </ul>
      )}
      {(page > 1 || hasMore) && (
        <nav aria-label="Pages" className="flex items-center gap-2">
          {page > 1 && <Link href={pageHref(view, q, page - 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>Previous</Link>}
          <span className="text-sm text-muted-foreground">Page {page}</span>
          {hasMore && <Link href={pageHref(view, q, page + 1)} className={buttonVariants({ variant: "outline", size: "sm" })}>Next</Link>}
        </nav>
      )}
    </>
  );
}

/** Card from the design. The whole card opens the member drawer; link icons only show which sites they use. */
function MemberCard({ m }: { m: DirectoryMember }) {
  const subtitle = m.profession ? PROFESSION_LABEL[m.profession] : m.headline;
  return (
    <Link
      href={`/members/${m.username}`}
      className="flex h-full flex-col gap-2 rounded-[10px] bg-primary p-1.5 pb-3 text-center text-primary-foreground transition-colors hover:bg-primary/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <span className="block aspect-square overflow-hidden rounded-[8px]">
        <Avatar person={m} large square fluid />
      </span>
      {/* Bold 20px yellow on #4F46E5 is "large text" (needs 3:1; it is about 4.4:1). */}
      <span className="line-clamp-2 px-1 text-xl font-bold leading-tight text-highlight">{m.displayName}</span>
      {subtitle && <span className="line-clamp-1 px-1 text-sm italic">{subtitle}</span>}
      {m.platforms.length > 0 && (
        <span aria-hidden="true" className="flex flex-wrap justify-center gap-1.5">
          {[...new Set(m.platforms)].slice(0, 5).map((p) => <SocialIcon key={p} platform={p} className="size-3.5" />)}
        </span>
      )}
    </Link>
  );
}
