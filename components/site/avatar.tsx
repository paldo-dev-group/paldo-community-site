import { avatarSrc } from "@/lib/profiles/queries";

type Person = { displayName: string; avatarPath: string | null; oauthAvatarUrl: string | null };

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/** Decorative by default (the name is always next to it). Falls back to initials. */
/** `fluid` fills its container (the container sets the size), for responsive cards. */
export function Avatar({ person, size = 40, large = false, square = false, fluid = false }: { person: Person; size?: number; large?: boolean; square?: boolean; fluid?: boolean }) {
  const shape = square ? "rounded-[10px]" : "rounded-full";
  const src = avatarSrc(person, large ? "large" : "small");
  const style = fluid ? { width: "100%", height: "100%" } : { width: size, height: size };
  if (!src) {
    return (
      <span aria-hidden="true" style={style} className={`inline-flex shrink-0 items-center justify-center ${shape} bg-muted ${square ? "text-4xl" : size < 32 ? "text-[9px]" : "text-xs"} font-semibold text-muted-foreground`}>
        {initials(person.displayName)}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- already a small re-encoded WebP; remote host varies (Supabase / OAuth)
    <img src={src} alt="" width={size} height={size} style={style} loading="lazy" referrerPolicy="no-referrer" className={`shrink-0 ${shape} bg-muted object-cover`} />
  );
}
