import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background p-8 text-center">
      <Logo className="mb-4" />
      <p className="text-4xl font-semibold tabular-nums">404</p>
      <h1 className="text-base font-semibold">Page not found</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        The page you&apos;re looking for doesn&apos;t exist or may have been removed.
      </p>
      <Button variant="outline" size="sm" asChild>
        <Link href="/">Go home</Link>
      </Button>
    </div>
  );
}
