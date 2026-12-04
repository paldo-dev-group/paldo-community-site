import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="mx-auto w-full max-w-3xl flex flex-col items-start gap-3">
      <h1 className="text-2xl font-bold tracking-tight">Page not found</h1>
      <p className="text-muted-foreground">This page doesn&apos;t exist, or you may not have access to it.</p>
      <Link href="/events" className={buttonVariants()}>Browse events</Link>
    </main>
  );
}
