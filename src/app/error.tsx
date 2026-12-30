"use client"; // Error boundaries must be Client Components

import { useEffect } from "react";
import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";

export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background p-8 text-center">
      <Logo className="mb-4" />
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        We couldn&apos;t load this page. It&apos;s probably temporary, so try again in a moment.
      </p>
      <div className="mt-3 flex gap-2">
        <Button size="sm" onClick={() => retry()}>
          Try again
        </Button>
        <Button variant="outline" size="sm" asChild>
          <Link href="/">Go home</Link>
        </Button>
      </div>
      {digest && <p className="mt-2 text-xs text-muted-foreground">Error reference: {digest}</p>}
    </div>
  );
}
