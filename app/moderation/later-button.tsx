"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export function LaterButton() {
  const router = useRouter();
  return <Button type="button" variant="ghost" onClick={() => router.replace("/moderation")}>Later</Button>;
}
