import type { Metadata } from "next";
import { LegalDraftNotice, LegalSection } from "@/components/site/legal";

export const metadata: Metadata = {
  title: "Privacy notice",
  description: "What the Paldo Developers Group events site collects, who can see it, and how to remove it.",
};

export default function PrivacyPage() {
  return (
    <main className="flex mx-auto w-full max-w-3xl *:max-w-prose flex-col gap-6">
      <h1 className="text-2xl font-bold tracking-tight">Privacy notice</h1>
      <LegalDraftNotice />
      <p>
        This site is run by volunteer organizers of the Paldo Developers Group. We handle personal data in line with the
        Philippine Data Privacy Act of 2012. This page explains what we collect and why, in plain language.
      </p>

      <LegalSection id="collect" title="What we collect">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Sign-in (Google or GitHub):</strong> your email address, which we use to recognise your account (and to suggest a
            username that you can change) and never show to other members, plus the name and profile picture from that account, used as starting points
            for your profile.
          </li>
          <li>
            <strong>Your profile:</strong> username, display name, and anything you choose to add: headline, bio,
            location, skills, what you are open to, social links and a profile photo.
          </li>
          <li>
            <strong>Events you share:</strong> the link, title, date, place and note. You can choose whether your name is
            shown as the sharer.
          </li>
          <li><strong>Going / Not going</strong> choices.</li>
          <li><strong>Recaps:</strong> text and photos you post, and reports you file about other content.</li>
          <li>
            <strong>Moderation records:</strong> what moderators decided and when, so decisions can be reviewed.
          </li>
          <li>
            <strong>Link clicks:</strong> we count how many times an event&apos;s outbound link is opened per day. We do
            not record who clicked, or their IP address.
          </li>
          <li>
            <strong>Cookies:</strong> only the ones needed to keep you signed in. The site has no advertising or analytics
            trackers.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="see" title="Who can see it">
        <ul className="list-disc space-y-1 pl-5">
          <li>Anyone can see public events, and how many people are going.</li>
          <li>
            <strong>Only signed-in members</strong> can see who is going, read recaps, and view photos. Guests see counts
            only.
          </li>
          <li>
            Profiles are visible to signed-in members only, unless you choose to make yours public in your settings.
          </li>
          <li>
            The <strong>Paldo Gang</strong> member directory shows your name, photo, role (or headline) and which sites you
            link to, and can be searched by name, username, headline and skills. Signed-in members see everyone listed; guests
            only see members whose profile is public. You can hide yourself from it in your settings.
          </li>
          <li>Moderators and the organizers can see everything needed to run the site.</li>
        </ul>
      </LegalSection>

      <LegalSection id="photos" title="Photos">
        <p>
          Recap photos may show people. We remove location and camera data from every uploaded photo and keep recap
          photos private to signed-in members. Profile photos are different: they are stored at hard-to-guess web
          addresses, and anyone who is given the exact address can open one. If you appear in a photo and want it removed, use <strong>Report</strong> on it and
          choose &quot;I&apos;m in this photo&quot;, and a moderator will review it.
        </p>
      </LegalSection>

      <LegalSection id="shared" title="Who else handles your data">
        <p>
          We use Supabase (database, sign-in and file storage), Vercel (hosting), and Google or GitHub for sign-in. When an
          event is announced in the Paldo Events WhatsApp group, a moderator posts the event link by hand: no member data
          is sent to WhatsApp.
        </p>
      </LegalSection>

      <LegalSection id="delete" title="Keeping, correcting and deleting your data">
        <p>
          We keep your data while your account exists. You can edit your profile at any time.
        </p>
        <p>
          You can delete your account yourself in <strong>Settings, Account and deletion</strong>. Deleting removes your
          profile details, profile photo, links, Going / Not going choices, recaps and recap photos, and the reports you
          filed. Events you shared are kept, without your name, and any still waiting for review are withdrawn. A
          placeholder named &quot;Deleted member&quot; remains where the site needs to point at you (for example in
          moderation records). If you cannot sign in, ask the organizers to delete your account.
        </p>
        <p>
          We also keep backup copies for disaster recovery. Deleted data stays in backups until they are replaced; we will
          set and publish the exact period before launch.
        </p>
        <p>
          Under the Data Privacy Act you also have the right to access your data, correct it, object to how it is used, and
          complain to the National Privacy Commission.
        </p>
      </LegalSection>

      <LegalSection id="contact" title="Contact">
        <p>Contact details for the organizers will be added here before launch.</p>
      </LegalSection>
    </main>
  );
}
