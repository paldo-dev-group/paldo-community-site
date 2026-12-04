import Link from "next/link";

const link = "rounded px-1 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-ring";

export function SiteFooter() {
  return (
    <footer className="mt-8">
      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-6 px-4 py-8 font-footer md:flex-row md:items-end md:justify-between md:px-16">
        <div>
          <p aria-hidden="true" className="font-logo text-7xl leading-none text-brand md:text-8xl">PDG</p>
          <p className="mt-3 text-[15px]">Paldo Developers Group</p>
          <p className="mt-1 max-w-[204px] text-xs text-[#848484]">
            A community pushing forward, so everyone in tech can reach their goals in life.
          </p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-5 gap-y-1 text-base text-[#848484]">
          <Link href="/guidelines" className={link}>Community guidelines</Link>
          <Link href="/privacy" className={link}>Privacy notice</Link>
          <a href="/calendar.ics" className={link}>Calendar feed</a>
        </nav>
      </div>
    </footer>
  );
}
