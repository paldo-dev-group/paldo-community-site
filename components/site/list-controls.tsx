import { Search } from "lucide-react";
import Link from "next/link";

const pill = "inline-flex h-8 items-center rounded-[10px] px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** Filter pills (links, `aria-current` on the active one) and a white search box, as in the design. Server component. */
export function ListControls({ basePath, views, view, q, navLabel, searchLabel }: {
  basePath: string;
  views: readonly (readonly [string, string])[];
  view: string;
  q: string;
  navLabel: string;
  searchLabel: string;
}) {
  return (
    <div className="flex flex-1 flex-col gap-3 md:flex-row md:items-center md:justify-between">
      <nav aria-label={navLabel} className="flex flex-wrap items-center gap-2">
        {views.map(([key, label]) => (
          <Link key={key} href={`${basePath}?view=${key}`} aria-current={view === key ? "page" : undefined}
            className={`${pill} ${view === key ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>
            {label}
          </Link>
        ))}
      </nav>
      <form method="get" role="search">
        <input type="hidden" name="view" value={view} />
        <div className="flex h-10 w-full items-center rounded-[6px] bg-[#f8fafc] text-[#101225] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring sm:w-[310px]">
          <label htmlFor="q" className="sr-only">{searchLabel}</label>
          <input id="q" name="q" type="search" defaultValue={q} placeholder="Search.."
            className="h-full min-w-0 flex-1 bg-transparent px-3 text-sm outline-none placeholder:text-[#5b5f73]" />
          <button type="submit" aria-label="Search" className="flex h-full items-center px-3 focus-visible:outline-2 focus-visible:outline-ring">
            <Search aria-hidden="true" className="size-5" />
          </button>
        </div>
      </form>
    </div>
  );
}
