import Link from "next/link";

const link = "rounded px-1 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-ring";

export function SiteFooter() {
  return (
    <footer className="mt-8 border-t">
      <nav aria-label="Footer" className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-4 text-sm text-muted-foreground">
        <Link href="/guidelines" className={link}>Community guidelines</Link>
        <Link href="/privacy" className={link}>Privacy notice</Link>
        <a href="/calendar.ics" className={link}>Calendar feed</a>
      </nav>
    </footer>
  );
}
