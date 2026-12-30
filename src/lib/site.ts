/** Canonical public origin, used for metadata, robots.txt and the sitemap. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://trydownbeat.app").replace(/\/$/, "");

export const SITE_NAME = "Downbeat";
export const SITE_TITLE = "Downbeat: Find time to play";
export const SITE_DESCRIPTION =
  "The easiest way for a band to find time to rehearse. Share one link, everyone taps their availability, no logins for the band.";
