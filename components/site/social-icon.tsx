import { Link2 } from "lucide-react";
import {
  siBehance, siBluesky, siDevdotto, siDiscord, siDribbble, siFacebook, siGithub, siGitlab,
  siHashnode, siInstagram, siMedium, siStackoverflow, siThreads, siTiktok, siX, siYoutube,
} from "simple-icons";
import type { SocialPlatform } from "@/lib/profiles/social";

// LinkedIn is missing from Simple Icons (removed from the package), so its mark is drawn here: a rounded
// square with "in" cut out (evenodd). Any site without a brand icon (websites, unknown) uses the generic link icon.
const LINKEDIN = {
  path: "M4 2h16a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM7.2 5.6a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zM5.7 10h3v8.5h-3zM10.5 10h2.8v1.2c.5-.8 1.5-1.4 2.9-1.4 2.4 0 3.4 1.5 3.4 3.9v4.8h-3v-4.3c0-1.1-.4-1.8-1.4-1.8s-1.8.7-1.8 1.9v4.2h-2.9z",
};
const ICONS: Partial<Record<SocialPlatform, { path: string }>> = {
  linkedin: LINKEDIN,
  github: siGithub, gitlab: siGitlab, x: siX, facebook: siFacebook, instagram: siInstagram,
  threads: siThreads, bluesky: siBluesky, youtube: siYoutube, tiktok: siTiktok, devto: siDevdotto,
  medium: siMedium, hashnode: siHashnode, stackoverflow: siStackoverflow, dribbble: siDribbble,
  behance: siBehance, discord: siDiscord,
};

/** Decorative: always rendered next to a text label, so it is hidden from assistive tech. */
export function SocialIcon({ platform, className = "size-4" }: { platform: SocialPlatform; className?: string }) {
  const icon = ICONS[platform];
  if (!icon) return <Link2 aria-hidden="true" className={className} />;
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" data-platform={platform} className={className}>
      <path d={icon.path} fillRule="evenodd" />
    </svg>
  );
}
