// In-process sliding-window rate limiter.
//
// Scope: this keeps its counters in the memory of ONE Node process. Downbeat
// runs as a single Railway instance, so that is enough today. Counters reset
// on every deploy/restart, and if the service is ever scaled to more than one
// replica each replica counts separately (an attacker gets N times the limit).
// At that point move the counters to a shared store (Postgres table or Redis)
// behind the same `consume`/`check` interface.

import { isIP } from "node:net";

export type RateLimitDecision =
  | { ok: true; remaining: number }
  | { ok: false; retryAfterSeconds: number };

export interface LimiterOptions {
  /** Clock override for tests. Defaults to Date.now. */
  now?: () => number;
  /** Upper bound on tracked keys; the least recently used are dropped past it. */
  maxKeys?: number;
}

/**
 * Allows at most `limit` hits per key in any rolling `windowMs` period. Keeps
 * the timestamps of the hits inside the window (at most `limit` per key), so
 * memory is bounded by `limit * maxKeys`.
 */
export class SlidingWindowLimiter {
  private readonly hits = new Map<string, number[]>();
  private readonly now: () => number;
  private readonly maxKeys: number;

  constructor(
    readonly limit: number,
    readonly windowMs: number,
    options: LimiterOptions = {}
  ) {
    if (!(limit >= 1) || !(windowMs > 0)) throw new Error("Rate limit needs limit >= 1 and windowMs > 0.");
    this.now = options.now ?? Date.now;
    this.maxKeys = options.maxKeys ?? 50_000;
  }

  /** Would a hit for `key` be allowed right now? Does not record anything. */
  check(key: string): RateLimitDecision {
    const now = this.now();
    const recent = this.recent(key, now);
    if (recent.length >= this.limit) {
      const freesAt = recent[recent.length - this.limit] + this.windowMs;
      return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((freesAt - now) / 1000)) };
    }
    return { ok: true, remaining: this.limit - recent.length };
  }

  /** Records a hit for `key` if it is allowed. Blocked attempts are not recorded. */
  consume(key: string): RateLimitDecision {
    const decision = this.check(key);
    if (!decision.ok) return decision;
    const now = this.now();
    const recent = this.recent(key, now);
    recent.push(now);
    // Re-insert so Map order tracks recency (oldest first) for eviction.
    this.hits.delete(key);
    this.hits.set(key, recent);
    this.housekeep(now);
    return { ok: true, remaining: decision.remaining - 1 };
  }

  reset(key?: string): void {
    if (key === undefined) this.hits.clear();
    else this.hits.delete(key);
  }

  get size(): number {
    return this.hits.size;
  }

  private recent(key: string, now: number): number[] {
    const list = this.hits.get(key);
    if (!list) return [];
    const cutoff = now - this.windowMs;
    let drop = 0;
    while (drop < list.length && list[drop] <= cutoff) drop++;
    return drop ? list.slice(drop) : list;
  }

  private housekeep(now: number): void {
    // Map order is last-hit order, so expired keys always form a prefix: drop that prefix, then
    // the least recently used live keys while over the cap. Amortised O(1) per hit, so a flood of
    // unique keys can't make each request scan the whole map.
    const cutoff = now - this.windowMs;
    for (const [key, list] of this.hits) {
      if (this.hits.size <= this.maxKeys && list[list.length - 1] > cutoff) break;
      this.hits.delete(key);
    }
  }
}

/**
 * Checks every (limiter, key) pair and records a hit in all of them only if
 * all allow it, so one blocked rule doesn't burn budget in the others.
 */
export function consumeAll(rules: Array<[SlidingWindowLimiter, string]>): RateLimitDecision {
  let remaining = Infinity;
  let retryAfterSeconds = 0;
  for (const [limiter, key] of rules) {
    const d = limiter.check(key);
    if (d.ok) remaining = Math.min(remaining, d.remaining);
    else retryAfterSeconds = Math.max(retryAfterSeconds, d.retryAfterSeconds);
  }
  if (retryAfterSeconds > 0) return { ok: false, retryAfterSeconds };
  for (const [limiter, key] of rules) limiter.consume(key);
  return { ok: true, remaining: remaining - 1 };
}

// Shared across module copies (Next can bundle a module into more than one
// server chunk) and across dev hot reloads.
const REGISTRY = Symbol.for("downbeat.rateLimiters");
type Registry = Map<string, SlidingWindowLimiter>;
function registry(): Registry {
  const g = globalThis as typeof globalThis & { [REGISTRY]?: Registry };
  return (g[REGISTRY] ??= new Map());
}

/** The process-wide limiter called `name` (created on first use). */
export function namedLimiter(name: string, limit: number, windowMs: number): SlidingWindowLimiter {
  const reg = registry();
  let limiter = reg.get(name);
  if (!limiter || limiter.limit !== limit || limiter.windowMs !== windowMs) {
    limiter = new SlidingWindowLimiter(limit, windowMs);
    reg.set(name, limiter);
  }
  return limiter;
}

/** Clears every named limiter. For tests. */
export function resetRateLimits(): void {
  for (const limiter of registry().values()) limiter.reset();
}

/** A 429 response for route handlers. */
export function tooManyRequests(retryAfterSeconds: number, message = "Too many requests. Please try again later."): Response {
  return new Response(JSON.stringify({ error: message }), {
    status: 429,
    headers: {
      "Content-Type": "application/json",
      "Retry-After": String(Math.max(1, Math.ceil(retryAfterSeconds))),
      "Cache-Control": "no-store",
    },
  });
}

/** "a minute", "7 minutes", "an hour": for user-facing "please wait" copy. */
export function waitPhrase(seconds: number): string {
  const minutes = Math.ceil(seconds / 60);
  if (minutes <= 1) return "a minute";
  if (minutes < 60) return `${minutes} minutes`;
  const hours = Math.ceil(minutes / 60);
  return hours === 1 ? "an hour" : `${hours} hours`;
}

// ---------- client IP ----------
//
// Railway's edge proxy terminates every public request and passes the client
// address to the app in two headers:
//   X-Real-IP        documented by Railway ("for identifying client's remote IP")
//   X-Forwarded-For  the edge discards any client-supplied value and writes the
//                    connecting IP as the first entry (Railway staff statement,
//                    and a spoof probe during the 2026-12 audit of a sibling
//                    Railway app showed a forged XFF was not honored).
// We use the FIRST X-Forwarded-For entry, falling back to X-Real-IP. Railway
// has reported cases where X-Real-IP held a CDN hop instead of the client,
// which would lump many users into one bucket; the first XFF hop does not have
// that problem. Values that don't parse as an IP address are ignored, so junk
// can't create arbitrary keys.
//
// This is only safe because nothing reaches the app except through Railway's
// edge. If a proxy/CDN is ever put in front (Cloudflare etc.), switch to that
// proxy's header (e.g. CF-Connecting-IP) and make sure the origin only accepts
// traffic from it.

export interface HeaderReader {
  get(name: string): string | null;
}

/** Strips a port and IPv6 brackets ("1.2.3.4:5678", "[::1]:443") and validates. */
function parseIp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let value = raw.trim();
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(value);
  if (bracketed) value = bracketed[1];
  else if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(value)) value = value.slice(0, value.lastIndexOf(":"));
  value = value.replace(/%.*$/, ""); // IPv6 zone id ("fe80::1%eth0") would break ipBucket
  return isIP(value) ? value : null;
}

/** The client's IP address as Railway's edge reported it, or null if absent/invalid. */
export function clientIpFromHeaders(h: HeaderReader): string | null {
  const firstForwarded = h.get("x-forwarded-for")?.split(",")[0];
  return parseIp(firstForwarded) ?? parseIp(h.get("x-real-ip"));
}

/**
 * Rate-limit bucket for an IP. IPv4 is used as is. IPv6 is grouped by /64,
 * because a single home or server connection usually owns a whole /64 and
 * could otherwise rotate through billions of addresses. IPv4-mapped IPv6
 * (::ffff:1.2.3.4) is treated as the IPv4 address.
 */
export function ipBucket(ip: string | null): string {
  if (!ip) return "unknown";
  if (isIP(ip) === 4) return ip;
  // The URL parser canonicalises IPv6 (lowercase, compressed, dotted tail to hex).
  const canonical = new URL(`http://[${ip}]/`).hostname.slice(1, -1);
  const [head, tail = ""] = canonical.split("::");
  const headGroups = head ? head.split(":") : [];
  const tailGroups = canonical.includes("::") ? (tail ? tail.split(":") : []) : [];
  const groups = canonical.includes("::")
    ? [...headGroups, ...Array(8 - headGroups.length - tailGroups.length).fill("0"), ...tailGroups]
    : headGroups;
  const n = groups.map((g) => parseInt(g, 16));
  if (n.slice(0, 5).every((x) => x === 0) && n[5] === 0xffff) {
    return [n[6] >> 8, n[6] & 255, n[7] >> 8, n[7] & 255].join(".");
  }
  return `${groups.slice(0, 4).map((g) => g.padStart(4, "0")).join(":")}::/64`;
}
