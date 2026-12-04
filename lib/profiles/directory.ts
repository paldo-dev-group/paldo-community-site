/** Pure helpers for the Paldo Gang directory (no database imports, so they unit-test offline). */

/** Escapes LIKE/ILIKE wildcards so a search for "50%" or "a_b" matches those characters literally. */
export function escapeLike(q: string): string {
  return q.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export const DIRECTORY_PAGE_SIZE = 24;
