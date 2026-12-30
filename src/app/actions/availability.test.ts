import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { availability, bands } from "@/db/schema";
import { createTestDb, insertBand, insertMember, insertPreClerkLeader, resetTestDb, type TestDb } from "@/test/db";

const holder = vi.hoisted(() => ({ db: null as unknown as TestDb }));
vi.mock("@/db", () => ({
  get db() {
    return holder.db;
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getCurrentProfile: async () => null }));

const { setAvailabilityBulk } = await import("./availability");
const { ACTION_LIMITS } = await import("@/lib/action-limits");
const { resetRateLimits } = await import("@/lib/rate-limit");
const { getDateColumns, getTimeSlots } = await import("@/lib/band-settings");

let band: Awaited<ReturnType<typeof insertBand>>;
let member: Awaited<ReturnType<typeof insertMember>>;

beforeAll(async () => {
  holder.db = await createTestDb();
});

beforeEach(async () => {
  await resetTestDb(holder.db);
  const leader = await insertPreClerkLeader(holder.db, []);
  // Nov 2026, weekends only, 17:00-22:00 hourly (the column defaults).
  band = await insertBand(holder.db, leader.id, "Basement Tapes");
  [band] = await holder.db.update(bands).set({ activeDays: [0, 6] }).where(eq(bands.id, band.id)).returning();
  member = await insertMember(holder.db, band.id, "Alex");
  resetRateLimits();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const rows = () => holder.db.select().from(availability).where(eq(availability.memberId, member.id));

describe("setAvailabilityBulk", () => {
  it("saves and clears cells of the grid", async () => {
    // Nov 1 2026 is a Sunday.
    const saved = await setAvailabilityBulk(band.slug, member.memberToken, [
      { date: "2026-11-01", timeSlot: "17:00", status: "available" },
      { date: "2026-11-01", timeSlot: "18:00", status: "maybe" },
    ]);
    expect(saved).toEqual({ ok: true });
    expect(await rows()).toHaveLength(2);

    await setAvailabilityBulk(band.slug, member.memberToken, [{ date: "2026-11-01", timeSlot: "17:00", status: null }]);
    expect((await rows()).map((r) => r.timeSlot)).toEqual(["18:00"]);
  });

  it("saves after-midnight slots under the evening's date", async () => {
    await holder.db.update(bands).set({ timeSlotStart: "22:00", timeSlotEnd: "02:00" }).where(eq(bands.id, band.id));
    const saved = await setAvailabilityBulk(band.slug, member.memberToken, [
      { date: "2026-11-07", timeSlot: "01:00", status: "available" },
    ]);
    expect(saved).toEqual({ ok: true });
    expect((await rows()).map((r) => `${r.date} ${r.timeSlot}`)).toEqual(["2026-11-07 01:00"]);
    // 02:00 would end at 03:00, past the window.
    expect(
      (await setAvailabilityBulk(band.slug, member.memberToken, [{ date: "2026-11-07", timeSlot: "02:00", status: "maybe" }])).ok
    ).toBe(false);
  });

  it("fills every cell of the grid in one save", async () => {
    const cells = getDateColumns(band).flatMap((c) =>
      getTimeSlots(band).map((slot) => ({ date: c.date, timeSlot: slot, status: "preferred" as const }))
    );
    expect(await setAvailabilityBulk(band.slug, member.memberToken, cells)).toEqual({ ok: true });
    expect(await rows()).toHaveLength(cells.length);
  });

  it("rejects cells outside the grid without writing anything", async () => {
    const outside = [
      { date: "2026-11-02", timeSlot: "17:00" }, // a Monday, not an active day
      { date: "2026-12-05", timeSlot: "17:00" }, // after the range
      { date: "2026-11-01", timeSlot: "09:00" }, // not a slot
      { date: "2026-11-01", timeSlot: "all_day" },
      { date: "2026-02-30", timeSlot: "17:00" },
      { date: "2026-11-01", timeSlot: "x".repeat(10_000) },
    ];
    for (const cell of outside) {
      const result = await setAvailabilityBulk(band.slug, member.memberToken, [
        { date: "2026-11-01", timeSlot: "17:00", status: "available" },
        { ...cell, status: "available" },
      ]);
      expect(result).toEqual({ ok: false, error: expect.stringMatching(/aren't part of this event/) });
    }
    expect(await rows()).toHaveLength(0);
  });

  it("rejects more updates than the grid has cells", async () => {
    const cellCount = getDateColumns(band).length * getTimeSlots(band).length;
    const updates = Array.from({ length: cellCount + 1 }, () => ({
      date: "2026-11-01",
      timeSlot: "17:00",
      status: "available" as const,
    }));
    const result = await setAvailabilityBulk(band.slug, member.memberToken, updates);
    expect(result).toEqual({ ok: false, error: expect.stringMatching(/more changes than this event has boxes/) });
  });

  it("keeps the last of repeated updates to one cell", async () => {
    const result = await setAvailabilityBulk(band.slug, member.memberToken, [
      { date: "2026-11-01", timeSlot: "17:00", status: "available" },
      { date: "2026-11-01", timeSlot: "17:00", status: "conflict" },
    ]);
    expect(result).toEqual({ ok: true });
    expect((await rows()).map((r) => r.status)).toEqual(["conflict"]);
  });

  it("uses the all-day slot for date-only events", async () => {
    await holder.db.update(bands).set({ scheduleType: "date_only" }).where(eq(bands.id, band.id));
    const ok = await setAvailabilityBulk(band.slug, member.memberToken, [
      { date: "2026-11-01", timeSlot: "all_day", status: "available" },
    ]);
    const timed = await setAvailabilityBulk(band.slug, member.memberToken, [
      { date: "2026-11-01", timeSlot: "17:00", status: "available" },
    ]);
    expect(ok).toEqual({ ok: true });
    expect(timed.ok).toBe(false);
  });

  it("rate limits saves per member", async () => {
    const update = [{ date: "2026-11-01", timeSlot: "17:00", status: "available" as const }];
    for (let i = 0; i < ACTION_LIMITS.availabilityPerMember.limit; i++) {
      expect((await setAvailabilityBulk(band.slug, member.memberToken, update)).ok).toBe(true);
    }
    expect(await setAvailabilityBulk(band.slug, member.memberToken, update)).toEqual({
      ok: false,
      error: expect.stringMatching(/Too many tries/),
    });
  });

  it("rejects a malformed token", async () => {
    expect(await setAvailabilityBulk(band.slug, "nope", [])).toEqual({ ok: false, error: "That link doesn't look right." });
  });
});
