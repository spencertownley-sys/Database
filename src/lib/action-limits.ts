// Rate limits for the public (no-login) Server Actions: joining a band,
// getting a spot back with a recovery code or rejoin link, passkey sign-in,
// and saving availability. Clerk's own sign-in/sign-up endpoints are rate limited by Clerk
// and are not wrapped here. See rate-limit.ts for the per-instance caveat.

import { headers } from "next/headers";
import { ValidationError } from "@/lib/action-errors";
import {
  clientIpFromHeaders,
  consumeAll,
  ipBucket,
  namedLimiter,
  waitPhrase,
  type SlidingWindowLimiter,
} from "@/lib/rate-limit";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const ACTION_LIMITS = {
  /**
   * New member rows. Per IP, plus a per-band ceiling so rotating IPs can't flood one roster.
   * Per IP is roomy on purpose: a whole band often joins at once from one venue's Wi-Fi.
   */
  joinPerIp: { limit: 30, windowMs: 10 * MINUTE },
  joinPerBand: { limit: 50, windowMs: HOUR },
  /** Recovery-code attempts (each one is a guess at a code). */
  recoverPerIp: { limit: 10, windowMs: 10 * MINUTE },
  /** Rejoin-link redemptions. */
  rejoinPerIp: { limit: 10, windowMs: 10 * MINUTE },
  /** Passkey sign-in: options + verify count separately, so this is about 15 sign-ins. */
  passkeySignInPerIp: { limit: 30, windowMs: 10 * MINUTE },
  /** Availability saves, per member. Saving is a button press, so this is far above normal use. */
  availabilityPerMember: { limit: 60, windowMs: 10 * MINUTE },
} as const;

type LimitName = keyof typeof ACTION_LIMITS;

function limiter(name: LimitName): SlidingWindowLimiter {
  const { limit, windowMs } = ACTION_LIMITS[name];
  return namedLimiter(`action:${name}`, limit, windowMs);
}

/** Shown to the user as the action's error. */
export class RateLimitedError extends ValidationError {
  constructor(readonly retryAfterSeconds: number) {
    super(`Too many tries in a short time. Please wait ${waitPhrase(retryAfterSeconds)} and try again.`);
  }
}

let warnedNoIp = false;

/** Rate-limit bucket for the current request's client IP. */
export async function requestIpBucket(): Promise<string> {
  let ip: string | null = null;
  try {
    ip = clientIpFromHeaders(await headers());
  } catch {
    // headers() only throws outside a request (scripts, unit tests).
  }
  if (!ip && process.env.NODE_ENV === "production" && !warnedNoIp) {
    warnedNoIp = true;
    console.warn("[rate-limit] No client IP header on a request; all such requests share one bucket.");
  }
  return ipBucket(ip);
}

/**
 * Records one attempt against each named limit (keyed by the client IP, or
 * by `keys[name]` when given) and throws RateLimitedError if any is spent.
 */
export async function enforceActionLimits(
  names: LimitName[],
  keys: Partial<Record<LimitName, string>> = {}
): Promise<void> {
  const ip = await requestIpBucket();
  const decision = consumeAll(names.map((name) => [limiter(name), keys[name] ?? ip]));
  if (!decision.ok) throw new RateLimitedError(decision.retryAfterSeconds);
}
