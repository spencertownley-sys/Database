"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Logo } from "@/components/brand/Logo";
import { ForgetStaleLink } from "@/components/recovery/ForgetStaleLink";
import { Button } from "@/components/ui/button";

/**
 * A personal link that matches no one (replaced after recovering on another
 * device, mistyped, or the event was deleted). Served with a 404 status, but
 * still points the member at the invite page, where they can get back in.
 */
export default function PersonalLinkNotFound() {
  const params = useParams<{ slug: string; token: string }>();
  const slug = typeof params?.slug === "string" ? params.slug : null;
  const token = typeof params?.token === "string" ? params.token : null;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4 text-center">
      <div className="mb-6">
        <Logo />
      </div>
      {slug && token && <ForgetStaleLink slug={slug} token={token} />}
      <h1 className="text-xl font-semibold">That link doesn&apos;t work anymore</h1>
      <p className="mt-2 max-w-sm text-muted-foreground">
        Your personal link may have been replaced — for example, if you got back in on another device. Use
        your recovery code or passkey on the invite page, or ask your band leader for a rejoin link. If the
        invite page doesn&apos;t open either, the event may have been removed.
      </p>
      {slug && (
        <Button asChild className="mt-6">
          <Link href={`/join/${encodeURIComponent(slug)}`}>Go to the invite page</Link>
        </Button>
      )}
    </div>
  );
}
