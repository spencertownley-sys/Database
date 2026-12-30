import { ClerkProvider } from "@clerk/nextjs";
import { hasClerkProvider } from "@/lib/auth-config";

/**
 * ClerkProvider for the routes that use Clerk (login, signup, dashboard).
 * It lives in those routes' layouts rather than the root layout so the public
 * pages (landing, member links) don't download Clerk's ~250 KB of scripts.
 * Because it is part of each route's own layout, client-side navigation from a
 * public page to /login still renders <SignIn> inside the provider.
 */
export function ClerkAppProvider({ children }: { children: React.ReactNode }) {
  if (!hasClerkProvider()) return <>{children}</>;
  return (
    <ClerkProvider
      signInUrl="/login"
      signUpUrl="/signup"
      afterSignOutUrl="/"
      appearance={{ variables: { colorPrimary: "hsl(258 90% 58%)" } }}
    >
      {children}
    </ClerkProvider>
  );
}
