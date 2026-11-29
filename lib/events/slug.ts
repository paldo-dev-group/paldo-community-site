const ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789"; // no confusing 0/o/1/l

export function newShortId(length = 8): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

export function slugify(title: string): string {
  const base = title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return base || "event";
}

/** Stable, shareable URL segment: `{title-words}-{shortId}`. Never changes after publication. */
export function buildSlug(title: string, shortId: string): string {
  return `${slugify(title)}-${shortId}`;
}
