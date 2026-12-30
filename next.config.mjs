/** @type {import('next').NextConfig} */

// Baseline hardening headers for every response. A full Content-Security-Policy
// is intentionally not set here: Clerk (clerk.trydownbeat.app) and the inline
// theme script need a tested policy first.
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

// Private app routes: member credential links, join/rejoin flows, the leader
// dashboard and the auth screens should never be indexed.
const noindex = [{ key: "X-Robots-Tag", value: "noindex, nofollow" }];
const privatePaths = [
  "/a/:path*",
  "/join/:path*",
  "/rejoin/:path*",
  "/dashboard",
  "/dashboard/:path*",
  "/login/:path*",
  "/signup/:path*",
];

const nextConfig = {
  poweredByHeader: false,
  async redirects() {
    // One canonical host: www.trydownbeat.app → https://trydownbeat.app, keeping
    // the path and query. next.config redirects run before src/proxy.ts (Clerk).
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "www.trydownbeat.app" }],
        destination: "https://trydownbeat.app/:path*",
        statusCode: 301,
      },
    ];
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      ...privatePaths.map((source) => ({ source, headers: noindex })),
    ];
  },
};

export default nextConfig;
