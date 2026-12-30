import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { availability, bandDayLabels, bandMembers, bands, profiles } from "@/db/schema";
import { createTestDb, insertBand, insertMember, insertPreClerkLeader, resetTestDb, type TestDb } from "@/test/db";

const holder = vi.hoisted(() => ({ db: null as unknown as TestDb, profile: null as unknown }));
vi.mock("@/db", () => ({
  get db() {
    return holder.db;
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getCurrentProfile: async () => holder.profile }));

const { addDayLabel, deleteBand, previewHiddenResponses, removeDayLabel, removeMember, updateBandSettings } =
  await import("./bands");

let band: Awaited<ReturnType<typeof insertBand>>;

beforeAll(async () => {
  holder.db = await createTestDb();
});

beforeEach(async () => {
  await resetTestDb(holder.db);
  const leader = await insertPreClerkLeader(holder.db, []);
  holder.profile = leader;
  // Nov 2026, weekends only.
  band = await insertBand(holder.db, leader.id, "Basement Tapes");
  await holder.db.update(bands).set({ activeDays: [0, 6] }).where(eq(bands.id, band.id));
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const labels = () => holder.db.select().from(bandDayLabels);

describe("addDayLabel", () => {
  it("labels event days", async () => {
    expect(await addDayLabel(band.id, ["2026-11-01", "2026-11-07", "2026-11-07"], "Load-in")).toEqual({ ok: true });
    expect((await labels()).map((l) => l.date).sort()).toEqual(["2026-11-01", "2026-11-07"]);
  });

  it("refuses days the event skips or that fall outside it", async () => {
    for (const date of ["2026-11-02", "2026-10-31", "2026-12-05", "2026-11-31", "nope"]) {
      expect(await addDayLabel(band.id, ["2026-11-01", date], "Load-in")).toEqual({
        ok: false,
        error: "You can only label days that are part of this event.",
      });
    }
    expect(await labels()).toHaveLength(0);
  });

  it("caps the label length", async () => {
    expect((await addDayLabel(band.id, ["2026-11-01"], "x".repeat(41))).ok).toBe(false);
    expect((await addDayLabel(band.id, ["2026-11-01"], "x".repeat(40))).ok).toBe(true);
  });
});

describe("malformed ids", () => {
  it("are 'Event not found' instead of a database error", async () => {
    const notFound = { ok: false, error: "Event not found." };
    expect(await addDayLabel("new", ["2026-11-01"], "Load-in")).toEqual(notFound);
    expect(await removeDayLabel("new", "2026-11-01")).toEqual(notFound);
    expect(await deleteBand("new")).toEqual(notFound);
    expect(await updateBandSettings("new", {} as never)).toEqual(notFound);
    expect(await removeMember("new", crypto.randomUUID())).toEqual(notFound);
    expect(await previewHiddenResponses("new", {} as never)).toEqual(notFound);
    expect(await removeMember(band.id, "nope")).toEqual({ ok: false, error: "Member not found." });
  });
});

describe("removeMember", () => {
  it("deletes the member and their availability", async () => {
    const alex = await insertMember(holder.db, band.id, "Alex");
    const jordan = await insertMember(holder.db, band.id, "Jordan");
    await holder.db.insert(availability).values([
      { memberId: alex.id, date: "2026-11-01", timeSlot: "17:00", status: "available" },
      { memberId: jordan.id, date: "2026-11-01", timeSlot: "17:00", status: "maybe" },
    ]);

    expect(await removeMember(band.id, alex.id)).toEqual({ ok: true });
    expect((await holder.db.select().from(bandMembers)).map((m) => m.name)).toEqual(["Jordan"]);
    expect((await holder.db.select().from(availability)).map((a) => a.memberId)).toEqual([jordan.id]);
  });

  it("only removes members of the leader's own events", async () => {
    const [other] = await holder.db
      .insert(profiles)
      .values({ id: crypto.randomUUID(), fullName: "Someone else" })
      .returning();
    const theirBand = await insertBand(holder.db, other.id, "Their Band");
    const theirs = await insertMember(holder.db, theirBand.id, "Pat");
    const mine = await insertMember(holder.db, band.id, "Alex");

    expect(await removeMember(theirBand.id, theirs.id)).toEqual({ ok: false, error: "Event not found." });
    // A member of someone else's band, passed with my band's id.
    expect(await removeMember(band.id, theirs.id)).toEqual({ ok: false, error: "Member not found." });
    expect(await holder.db.select().from(bandMembers)).toHaveLength(2);
    expect(mine).toBeTruthy();
  });
});

describe("previewHiddenResponses", () => {
  const settings = {
    name: "Basement Tapes",
    scheduleType: "date_time" as const,
    startDate: "2026-11-01",
    endDate: "2026-11-30",
    activeDays: [0, 6],
    timeSlotStart: "17:00",
    timeSlotEnd: "22:00",
    timeSlotMinutes: 60,
    eventDurationMinutes: 120,
    locationType: "tbd" as const,
    timezone: "America/New_York",
  };

  it("counts answers that show now but fall outside the proposed grid", async () => {
    const alex = await insertMember(holder.db, band.id, "Alex");
    const jordan = await insertMember(holder.db, band.id, "Jordan");
    await holder.db.insert(availability).values([
      { memberId: alex.id, date: "2026-11-01", timeSlot: "17:00", status: "available" },
      { memberId: alex.id, date: "2026-11-29", timeSlot: "21:00", status: "available" },
      { memberId: jordan.id, date: "2026-11-29", timeSlot: "18:00", status: "maybe" },
      // Already hidden (a Monday): not counted again.
      { memberId: jordan.id, date: "2026-11-02", timeSlot: "17:00", status: "maybe" },
    ]);

    expect(await previewHiddenResponses(band.id, settings)).toEqual({ ok: true, data: { responses: 0, members: 0 } });
    // Shorter range and a narrower window: hides Nov 29 entirely, and 17:00 elsewhere.
    expect(
      await previewHiddenResponses(band.id, { ...settings, endDate: "2026-11-15", timeSlotStart: "18:00" })
    ).toEqual({ ok: true, data: { responses: 3, members: 2 } });
    // Switching to all-day hides every timed answer.
    expect(await previewHiddenResponses(band.id, { ...settings, scheduleType: "date_only" })).toEqual({
      ok: true,
      data: { responses: 3, members: 2 },
    });
    // Nothing was deleted.
    expect(await holder.db.select().from(availability)).toHaveLength(4);
  });

  it("rejects invalid settings", async () => {
    expect((await previewHiddenResponses(band.id, { ...settings, endDate: "2026-10-01" })).ok).toBe(false);
  });
});
