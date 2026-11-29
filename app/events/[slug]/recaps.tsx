import Link from "next/link";
import { Avatar } from "@/components/site/avatar";
import { Button } from "@/components/ui/button";
import type { Profile } from "@/lib/auth/session";
import { MAX_PHOTOS_PER_POST } from "@/lib/media/recap";
import { listEventRecaps, recapCount } from "@/lib/recaps/queries";
import { MAX_RECAP_BODY, recapsOpen } from "@/lib/recaps/service";
import { PhotoGrid } from "./photo-grid";
import { deleteRecapPhotoAction, deleteRecapPostAction, editRecapPostAction, reportAction } from "./recap-actions";
import { RecapComposer } from "./recap-composer";

const REASONS: [string, string][] = [
  ["inappropriate", "Inappropriate"], ["spam", "Spam"], ["i_am_in_this_photo", "I'm in a photo and want it removed"], ["other", "Something else"],
];

const when = (d: Date, tz: string) =>
  new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeZone: tz }).format(d);

/** Recap section. Guests see a count; text, names and photos are for signed-in members. */
export async function RecapSection({ event, viewer }: { event: { id: string; slug: string; status: string; startsAt: Date; timezone: string }; viewer: Profile | null }) {
  if (event.status !== "published" || !recapsOpen(event, new Date())) return null;

  if (!viewer) {
    const n = await recapCount(event.id);
    return (
      <section id="recaps" aria-labelledby="recaps-h" className="flex flex-col gap-2 rounded-lg border p-4">
        <h2 id="recaps-h" className="font-semibold">Recaps{n > 0 ? ` (${n})` : ""}</h2>
        <p className="text-sm text-muted-foreground">
          <Link href={`/sign-in?next=${encodeURIComponent(`/events/${event.slug}`)}`} className="underline">Sign in</Link> to read recaps, see photos and post your own.
        </p>
      </section>
    );
  }

  const posts = await listEventRecaps(event.id);
  return (
    <section id="recaps" aria-labelledby="recaps-h" className="flex flex-col gap-4">
      <h2 id="recaps-h" className="text-lg font-semibold">Recaps</h2>
      <RecapComposer eventId={event.id} slug={event.slug} />

      {posts.length === 0 && <p className="text-sm text-muted-foreground">No recaps yet. Be the first to share how it went.</p>}
      {posts.map((post) => {
        const mine = post.authorId === viewer.id;
        return (
          <article key={post.id} aria-label={`Recap by ${post.author.displayName}`} className="flex flex-col gap-3 rounded-lg border p-4">
            <header className="flex items-center gap-2 text-sm">
              <Avatar person={post.author} size={28} />
              <Link href={`/members/${post.author.username}`} className="font-medium hover:underline">{post.author.displayName}</Link>
              <time dateTime={post.createdAt.toISOString()} className="text-muted-foreground">{when(post.createdAt, event.timezone)}</time>
            </header>

            {post.bodyMd && <p className="whitespace-pre-line break-words">{post.bodyMd}</p>}
            {post.photos.length > 0 && <PhotoGrid photos={post.photos} slug={event.slug} canReport ownPost={mine} />}

            {mine ? (
              <div className="flex flex-col gap-2 text-sm">
                <details>
                  <summary className="cursor-pointer underline">Edit text</summary>
                  <form action={editRecapPostAction} className="mt-2 flex flex-col gap-2">
                    <input type="hidden" name="slug" value={event.slug} />
                    <input type="hidden" name="postId" value={post.id} />
                    <label className="flex flex-col gap-1"><span>Recap text</span>
                      <textarea name="body" defaultValue={post.bodyMd ?? ""} maxLength={MAX_RECAP_BODY} className="min-h-24 rounded-lg border bg-background p-2" />
                    </label>
                    <Button type="submit" size="sm" className="self-start">Save text</Button>
                  </form>
                </details>
                {post.photos.length < MAX_PHOTOS_PER_POST && (
                  <details>
                    <summary className="cursor-pointer underline">Add photos</summary>
                    <div className="mt-2"><RecapComposer eventId={event.id} slug={event.slug} postId={post.id} slotsLeft={MAX_PHOTOS_PER_POST - post.photos.length} /></div>
                  </details>
                )}
                {post.photos.length > 0 && (
                  <details>
                    <summary className="cursor-pointer underline">Remove a photo</summary>
                    <ul className="mt-2 flex flex-wrap gap-2">
                      {post.photos.map((p, i) => (
                        <li key={p.id}>
                          <form action={deleteRecapPhotoAction}>
                            <input type="hidden" name="slug" value={event.slug} />
                            <input type="hidden" name="photoId" value={p.id} />
                            <Button type="submit" variant="outline" size="sm">Remove photo {i + 1}</Button>
                          </form>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                <form action={deleteRecapPostAction}>
                  <input type="hidden" name="slug" value={event.slug} />
                  <input type="hidden" name="postId" value={post.id} />
                  <Button type="submit" variant="outline" size="sm">Delete this recap</Button>
                </form>
              </div>
            ) : (
              <details className="text-sm">
                <summary className="cursor-pointer text-muted-foreground underline">Report this recap</summary>
                <form action={reportAction} className="mt-2 flex flex-col gap-2">
                  <input type="hidden" name="slug" value={event.slug} />
                  <input type="hidden" name="entityType" value="recap_post" />
                  <input type="hidden" name="entityId" value={post.id} />
                  <label className="flex flex-col gap-1"><span>Reason</span>
                    <select name="reason" defaultValue="inappropriate" className="h-8 rounded-lg border bg-background px-2">
                      {REASONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1"><span>Details (optional)</span>
                    <textarea name="details" maxLength={500} className="rounded-lg border bg-background p-2" />
                  </label>
                  <Button type="submit" size="sm" className="self-start">Send report</Button>
                </form>
              </details>
            )}
          </article>
        );
      })}
    </section>
  );
}
