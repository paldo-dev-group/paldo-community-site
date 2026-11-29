import { Link2 } from "lucide-react";
import {
  siBehance, siBluesky, siDevdotto, siDiscord, siDribbble, siFacebook, siGithub, siGitlab,
  siHashnode, siInstagram, siMedium, siStackoverflow, siThreads, siTiktok, siX, siYoutube,
} from "simple-icons";
import type { SocialPlatform } from "@/lib/profiles/social";

// LinkedIn's mark was removed from Simple Icons at the owner's request, so it (and any
// unknown site) uses the generic link icon.
const ICONS: Partial<Record<SocialPlatform, { path: string }>> = {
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
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d={icon.path} />
    </svg>
  );
}
