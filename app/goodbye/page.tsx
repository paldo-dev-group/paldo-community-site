import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export const metadata = { title: "Account deleted" };

export default function GoodbyePage() {
  return (
    <main className="flex mx-auto w-full max-w-3xl *:max-w-prose flex-col items-start gap-3">
      <h1 className="text-2xl font-bold tracking-tight">Your account has been deleted</h1>
      <p className="text-muted-foreground">
        Your profile, photos and recaps are gone. Thanks for being part of the community.
      </p>
      <Link href="/" className={buttonVariants()}>Back to events</Link>
    </main>
  );
}
