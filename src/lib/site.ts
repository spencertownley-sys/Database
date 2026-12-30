/** Canonical public origin, used for metadata, robots.txt and the sitemap. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://trydownbeat.app").replace(/\/$/, "");

export const SITE_NAME = "Downbeat";
export const SITE_TITLE = "Downbeat: Find time to play";
export const SITE_DESCRIPTION =
  "The easiest way for a band to find time to rehearse. Share one link, everyone taps their availability, no logins for the band.";

/** Address shown on the privacy and terms pages for questions and data requests. */
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "hello@trydownbeat.app";

/** Date the privacy policy and terms last changed. Update it whenever either page changes. */
export const LEGAL_UPDATED = "December 30, 2026";
