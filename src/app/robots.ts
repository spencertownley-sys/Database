import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Marketing pages are open to search and AI crawlers. Everything else is
// private app surface (member credential links, join/rejoin, the dashboard).
const PRIVATE = ["/a/", "/join/", "/rejoin/", "/dashboard", "/login", "/signup", "/api/"];

const AI_BOTS = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-SearchBot",
  "Claude-User",
  "PerplexityBot",
  "Google-Extended",
  "Applebot-Extended",
  "CCBot",
  "Bytespider",
  "meta-externalagent",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: PRIVATE },
      { userAgent: AI_BOTS, allow: "/", disallow: PRIVATE },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
