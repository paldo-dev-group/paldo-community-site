import type { Metadata } from "next";
import { LegalDraftNotice, LegalSection } from "@/components/site/legal";

export const metadata: Metadata = {
  title: "Community guidelines",
  description: "How we keep the Paldo Developers Group events site useful and safe.",
};

export default function GuidelinesPage() {
  return (
    <main className="flex mx-auto w-full max-w-3xl *:max-w-prose flex-col gap-6">
      <h1 className="text-2xl font-bold tracking-tight">Community guidelines</h1>
      <LegalDraftNotice />
      <p>
        This site exists so people in the Paldo developer community can find tech events and share what happened at them.
        These rules keep it useful and safe for everyone.
      </p>

      <LegalSection id="events" title="Sharing events">
        <ul className="list-disc space-y-1 pl-5">
          <li>Events must be technology-related and relevant to the community.</li>
          <li>Share the real event page. Links that mislead, phish or hide where they go are not allowed.</li>
          <li>
            Not allowed: multi-level marketing, get-rich-quick or unregistered investment schemes, and anything
            discriminatory, harassing or sexual.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="covers" title="Cover images">
        <ul className="list-disc space-y-1 pl-5">
          <li>Only upload a cover image you made or have permission to use.</li>
          <li>
            When you share a link, we may copy the event page&apos;s cover image so it shows here. It is credited to the
            organizer&apos;s site with a link back, and it is used only on that event&apos;s page, card and share preview.
            Please do not reuse it elsewhere.
          </li>
          <li>
            If you made an image and want it taken down, use <strong>Report</strong> on the event or contact us. A
            moderator will remove it.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="recaps" title="Recaps and photos">
        <ul className="list-disc space-y-1 pl-5">
          <li>Post photos from the event you are writing about.</li>
          <li>Respect people who do not want to be photographed. If someone asks, take the photo down.</li>
          <li>Do not post photos of children without a parent or guardian&apos;s consent.</li>
          <li>
            If you are in a photo and want it removed, use <strong>Report</strong> and choose &quot;I&apos;m in this
            photo&quot;. A moderator will look at it.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="behaviour" title="Behaviour">
        <p>Be kind and stay on topic. No harassment, hate, threats or spam.</p>
      </LegalSection>

      <LegalSection id="moderation" title="Moderation">
        <p>
          Moderators may reject events, and hide or remove posts and photos. Moderator actions are recorded.
          Accounts that repeatedly break these rules can be suspended.
        </p>
      </LegalSection>
    </main>
  );
}
