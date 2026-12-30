import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { availability } from "@/db/schema";
import { createTestDb, insertBand, insertMember, insertPreClerkLeader, resetTestDb, type TestDb } from "@/test/db";

const holder = vi.hoisted(() => ({ db: null as unknown as TestDb }));
vi.mock("@/db", () => ({
  get db() {
    return holder.db;
  },
}));

const { getBandForLeader, getBandSettingsForLeader } = await import("./bands");
const { getMemberByToken } = await import("./members");

let leader: Awaited<ReturnType<typeof insertPreClerkLeader>>;
let band: Awaited<ReturnType<typeof insertBand>>;

beforeAll(async () => {
  holder.db = await createTestDb();
});

beforeEach(async () => {
  await resetTestDb(holder.db);
  leader = await insertPreClerkLeader(holder.db, []);
  band = await insertBand(holder.db, leader.id, "Basement Tapes");
});

describe("malformed ids", () => {
  it("are not found instead of a Postgres error", async () => {
    await expect(getBandForLeader("new", leader.id)).resolves.toBeNull();
    await expect(getBandSettingsForLeader("new", leader.id)).resolves.toBeNull();
    await expect(getMemberByToken(band.slug, "not-a-token")).resolves.toBeNull();
  });

  it("don't get in the way of real ids", async () => {
    const alex = await insertMember(holder.db, band.id, "Alex");
    expect((await getBandForLeader(band.id, leader.id))?.id).toBe(band.id);
    expect((await getBandSettingsForLeader(band.id, leader.id))?.id).toBe(band.id);
    expect((await getMemberByToken(band.slug, alex.memberToken))?.member.id).toBe(alex.id);
  });
});

describe("getBandForLeader", () => {
  it("reports when each member last changed their availability, not when they last looked", async () => {
    const alex = await insertMember(holder.db, band.id, "Alex");
    const jordan = await insertMember(holder.db, band.id, "Jordan");
    const answered = new Date("2026-10-20T12:00:00Z");
    await holder.db.insert(availability).values([
      { memberId: alex.id, date: "2026-11-01", timeSlot: "17:00", status: "available", updatedAt: new Date("2026-10-01T12:00:00Z") },
      { memberId: alex.id, date: "2026-11-02", timeSlot: "17:00", status: "maybe", updatedAt: answered },
    ]);
    // Viewing their page doesn't count as an update.
    await getMemberByToken(band.slug, alex.memberToken);

    const detail = await getBandForLeader(band.id, leader.id);
    const byName = Object.fromEntries(detail!.members.map((m) => [m.name, m.lastAnsweredAt]));
    expect(byName.Alex).toEqual(answered);
    expect(byName.Jordan).toBeNull();
    expect(jordan).toBeTruthy();
  });

  it("counts each member's answers on the current grid only", async () => {
    const alex = await insertMember(holder.db, band.id, "Alex");
    await insertMember(holder.db, band.id, "Jordan");
    await holder.db.insert(availability).values([
      { memberId: alex.id, date: "2026-11-01", timeSlot: "17:00", status: "available" },
      { memberId: alex.id, date: "2026-11-02", timeSlot: "18:00", status: "maybe" },
      // Outside the 17:00–22:00 window, and outside the date range: hidden, not counted.
      { memberId: alex.id, date: "2026-11-02", timeSlot: "08:00", status: "maybe" },
      { memberId: alex.id, date: "2026-12-15", timeSlot: "17:00", status: "maybe" },
    ]);
    const detail = await getBandForLeader(band.id, leader.id);
    expect(Object.fromEntries(detail!.members.map((m) => [m.name, m.responseCount]))).toEqual({ Alex: 2, Jordan: 0 });
  });

  it("skips the aggregate when nobody has joined", async () => {
    expect((await getBandForLeader(band.id, leader.id))!.aggregate).toEqual({});
  });
});
