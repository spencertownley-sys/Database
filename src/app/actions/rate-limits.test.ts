// The public Server Actions, run against a real (PGlite) database with the
// client IP coming from the request headers the way Railway's edge sends it.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bandMembers } from "@/db/schema";
import { createTestDb, insertBand, insertMember, insertPreClerkLeader, resetTestDb, type TestDb } from "@/test/db";

const holder = vi.hoisted(() => ({ db: null as unknown as TestDb, ip: "203.0.113.10" }));
vi.mock("@/db", () => ({
  get db() {
    return holder.db;
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getCurrentProfile: async () => null }));
vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({ host: "localhost:3000", "x-forwarded-for": `${holder.ip}, 100.64.0.7`, "x-real-ip": holder.ip }),
}));

const { joinBand } = await import("./members");
const { recoverMember, spendRejoinLink } = await import("./recovery");
const { passkeySignInOptions } = await import("./passkeys");
const { ACTION_LIMITS } = await import("@/lib/action-limits");
const { resetRateLimits } = await import("@/lib/rate-limit");
const { hashRecoveryCode } = await import("@/lib/recovery");

let band: Awaited<ReturnType<typeof insertBand>>;

beforeAll(async () => {
  holder.db = await createTestDb();
});

beforeEach(async () => {
  await resetTestDb(holder.db);
  const leader = await insertPreClerkLeader(holder.db, []);
  band = await insertBand(holder.db, leader.id, "Basement Tapes");
  holder.ip = "203.0.113.10";
  resetRateLimits();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const TOO_MANY = /Too many tries in a short time\. Please wait \d+ minutes and try again\./;

describe("joinBand rate limit", () => {
  it("allows 30 joins per IP per 10 minutes, then shows a friendly error and adds no row", async () => {
    const { limit } = ACTION_LIMITS.joinPerIp;
    for (let i = 0; i < limit; i++) {
      expect((await joinBand(band.slug, `Player ${i}`)).ok).toBe(true);
    }
    const blocked = await joinBand(band.slug, "One Too Many");
    expect(blocked).toEqual({ ok: false, error: expect.stringMatching(TOO_MANY) });
    expect(await holder.db.select().from(bandMembers)).toHaveLength(limit);

    // Someone on another connection is unaffected.
    holder.ip = "198.51.100.20";
    expect((await joinBand(band.slug, "Different Person")).ok).toBe(true);
  });

  it("caps joins per band even when the IPs rotate", async () => {
    const { limit } = ACTION_LIMITS.joinPerBand;
    for (let i = 0; i < limit; i++) {
      holder.ip = `192.0.2.${i + 1}`;
      expect((await joinBand(band.slug, `Player ${i}`)).ok).toBe(true);
    }
    holder.ip = "192.0.2.200";
    expect(await joinBand(band.slug, "Flooder")).toEqual({ ok: false, error: expect.stringMatching(/Too many tries/) });
  });

  it("groups an IPv6 /64 into one bucket", async () => {
    for (let i = 0; i < ACTION_LIMITS.joinPerIp.limit; i++) {
      holder.ip = `2001:db8:aa:bb::${(i + 1).toString(16)}`;
      expect((await joinBand(band.slug, `Player ${i}`)).ok).toBe(true);
    }
    holder.ip = "2001:db8:aa:bb:ffff::1";
    expect((await joinBand(band.slug, "Rotated")).ok).toBe(false);
  });
});

describe("recovery rate limits", () => {
  it("stops recovery-code guessing after 10 tries, even with the right code", async () => {
    const code = "K7QM-2RXD-HV9P";
    await insertMember(holder.db, band.id, "Alex", hashRecoveryCode(code));
    for (let i = 0; i < ACTION_LIMITS.recoverPerIp.limit; i++) {
      const wrong = await recoverMember(band.slug, "AAAA-BBBB-CCCC");
      expect(wrong.ok).toBe(false);
      if (!wrong.ok) expect(wrong.error).toMatch(/doesn't match/);
    }
    expect(await recoverMember(band.slug, code)).toEqual({ ok: false, error: expect.stringMatching(TOO_MANY) });

    holder.ip = "198.51.100.20";
    expect((await recoverMember(band.slug, code)).ok).toBe(true);
  });

  it("limits rejoin-link attempts per IP", async () => {
    for (let i = 0; i < ACTION_LIMITS.rejoinPerIp.limit; i++) {
      expect((await spendRejoinLink(`bogus-${i}`)).ok).toBe(false);
    }
    expect(await spendRejoinLink("bogus-final")).toEqual({ ok: false, error: expect.stringMatching(TOO_MANY) });
  });

  it("limits passkey sign-in challenges per IP", async () => {
    for (let i = 0; i < ACTION_LIMITS.passkeySignInPerIp.limit; i++) {
      expect((await passkeySignInOptions(band.slug)).ok).toBe(true);
    }
    expect(await passkeySignInOptions(band.slug)).toEqual({ ok: false, error: expect.stringMatching(TOO_MANY) });
  });
});

describe("joinBand per-band budget", () => {
  it("isn't spent by failed joins", async () => {
    await insertMember(holder.db, band.id, "Alex");
    const { limit } = ACTION_LIMITS.joinPerBand;
    // Rotating IPs, each repeating a taken name, past the per-band limit.
    for (let i = 0; i < limit + 5; i++) {
      holder.ip = `192.0.2.${i + 1}`;
      const result = await joinBand(band.slug, "Alex");
      expect(result).toEqual({ ok: false, error: expect.stringMatching(/already goes by that name/) });
    }
    holder.ip = "198.51.100.20";
    expect((await joinBand(band.slug, "Jordan")).ok).toBe(true);
  });

  it("isn't spent by joins to a band that doesn't exist", async () => {
    for (let i = 0; i < ACTION_LIMITS.joinPerBand.limit + 5; i++) {
      holder.ip = `192.0.2.${i + 1}`;
      expect((await joinBand("no-such-band", `Player ${i}`)).ok).toBe(false);
    }
    holder.ip = "198.51.100.20";
    expect((await joinBand(band.slug, "Jordan")).ok).toBe(true);
  });
});
