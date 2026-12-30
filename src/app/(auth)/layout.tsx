import { ClerkAppProvider } from "@/components/auth/ClerkAppProvider";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <ClerkAppProvider>{children}</ClerkAppProvider>;
}
