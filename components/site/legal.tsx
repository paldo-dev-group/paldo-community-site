import type { ReactNode } from "react";

/**
 * The privacy notice and community guidelines are DRAFTS until the organizers approve them (plan §11)
 * and the Data Privacy Act obligations have been reviewed. Set this to false once they have signed off.
 */
export const LEGAL_IS_DRAFT = true;

export function LegalDraftNotice() {
  if (!LEGAL_IS_DRAFT) return null;
  return (
    <p role="note" className="rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
      <strong>Draft.</strong> This text is waiting for approval by the Paldo Developers Group organizers and has not been
      reviewed against the Data Privacy Act yet. It may change before launch.
    </p>
  );
}

export function LegalSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h2 id={id} className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}
