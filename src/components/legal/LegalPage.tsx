import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { LEGAL_UPDATED } from "@/lib/site";

/** Shared shell for the privacy policy and terms: site header, readable column, footer links. */
export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b">
        <div className="container flex h-16 items-center">
          <Link href="/" aria-label="Downbeat home">
            <Logo />
          </Link>
        </div>
      </header>
      <main id="main-content" className="container max-w-2xl py-10">
        <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">Last updated {LEGAL_UPDATED}</p>
        <div className="mt-8 space-y-8 text-[15px] leading-relaxed [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:mt-1 [&_p+p]:mt-3 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5 [&_a]:font-medium [&_a]:underline [&_a]:underline-offset-2">
          {children}
        </div>
      </main>
      <footer className="border-t py-8">
        <div className="container flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
          <Link href="/" className="hover:text-foreground">Home</Link>
          <Link href="/privacy" className="hover:text-foreground">Privacy</Link>
          <Link href="/terms" className="hover:text-foreground">Terms</Link>
        </div>
      </footer>
    </div>
  );
}
