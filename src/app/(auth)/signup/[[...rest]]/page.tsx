import type { Metadata } from "next";
import { SignUp } from "@clerk/nextjs";
import { AuthUnavailable } from "@/components/auth/AuthUnavailable";
import { isAuthConfigured } from "@/lib/auth-config";

export const dynamic = "force-dynamic";

// Private app route: keep it out of search results even if a link leaks.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function SignupPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background p-4">
      {isAuthConfigured() ? (
        <SignUp path="/signup" signInUrl="/login" fallbackRedirectUrl="/dashboard" />
      ) : (
        <AuthUnavailable />
      )}
      <p className="max-w-sm text-center text-xs text-muted-foreground">
        Only band leaders need an account — your bandmates just get a link.
      </p>
    </div>
  );
}
