import { describe, expect, it } from "vitest";
import { addMinutesToSlot, rankBestTimes, slotsNeeded, todayInTimeZone } from "./best-times";
import { ALL_DAY_SLOT, type AvailabilityStatus } from "./constants";
import type { AggregateGrid, DateColumn } from "@/types";

type Answers = Record<string, Record<string, Record<string, AvailabilityStatus>>>; // name -> date -> slot -> status

/** Builds an aggregate the same way the dashboard does (every member counted in every cell). */
function aggregate(answers: Answers, dates: string[], slots: string[]): AggregateGrid {
  const grid: AggregateGrid = {};
  for (const date of dates) {
    grid[date] = {};
    for (const slot of slots) {
      const c = {
        conflict: 0, maybe: 0, available: 0, preferred: 0, unfilled: 0,
        conflictNames: [] as string[], maybeNames: [] as string[], availableNames: [] as string[],
        preferredNames: [] as string[], unfilledNames: [] as string[],
      };
      for (const [name, byDate] of Object.entries(answers)) {
        const status = byDate[date]?.[slot] ?? "unfilled";
        c[status] += 1;
        c[`${status}Names` as const].push(name);
      }
      grid[date][slot] = c;
    }
  }
  return grid;
}

const cols = (dates: string[]): DateColumn[] => dates.map((date) => ({ date, label: null, dayOfWeek: 0 }));

describe("slotsNeeded", () => {
  it("rounds the event up to whole slots and stays inside the window", () => {
    expect(slotsNeeded(120, 60, 5)).toBe(2);
    expect(slotsNeeded(90, 60, 5)).toBe(2);
    expect(slotsNeeded(60, 60, 5)).toBe(1);
    expect(slotsNeeded(0, 60, 5)).toBe(1);
    expect(slotsNeeded(600, 60, 5)).toBe(5);
    expect(slotsNeeded(120, 60, 1)).toBe(1);
  });
});

describe("todayInTimeZone", () => {
  it("uses the band's calendar date, not UTC's", () => {
    const lateEvening = new Date("2026-11-04T03:30:00Z"); // 10:30 PM Nov 3 in New York
    expect(todayInTimeZone("America/New_York", lateEvening)).toBe("2026-11-03");
    expect(todayInTimeZone("UTC", lateEvening)).toBe("2026-11-04");
  });
});

describe("rankBestTimes", () => {
  const dates = ["2026-11-06", "2026-11-07"];
  const slots = ["18:00", "19:00", "20:00"];

  it("ranks by Preferred + Available, then fewer conflicts, then more maybes", () => {
    const answers: Answers = {
      Alex: { "2026-11-06": { "18:00": "preferred", "19:00": "available", "20:00": "available" }, "2026-11-07": { "18:00": "available" } },
      Jordan: { "2026-11-06": { "18:00": "available", "19:00": "conflict", "20:00": "maybe" }, "2026-11-07": { "18:00": "available" } },
      Sam: { "2026-11-06": { "18:00": "available", "19:00": "available" }, "2026-11-07": { "18:00": "conflict" } },
    };
    const result = rankBestTimes({
      aggregate: aggregate(answers, dates, slots),
      dateColumns: cols(dates),
      timeSlots: slots,
      slotMinutes: 60,
      durationMinutes: 60,
      today: "2026-11-01",
    });
    expect(result.map((r) => `${r.date} ${r.slots.join(",")} ${r.canMakeIt}`)).toEqual([
      "2026-11-06 18:00 3",
      // Two can make each of these, with one conflict apiece: the earlier one goes first.
      "2026-11-06 19:00 2",
      "2026-11-07 18:00 2",
      "2026-11-06 20:00 1",
    ]);
    const nov7 = result.find((r) => r.date === "2026-11-07")!;
    expect(nov7.conflictNames).toEqual(["Sam"]);
    const eight = result.find((r) => r.slots[0] === "20:00")!;
    expect(eight.maybeNames).toEqual(["Jordan"]);
    expect(eight.unfilledNames).toEqual(["Sam"]);
  });

  it("breaks a tie in who can make it by fewer conflicts, then more maybes", () => {
    const answers: Answers = {
      A: { "2026-11-06": { "18:00": "available", "19:00": "available", "20:00": "available" } },
      B: { "2026-11-06": { "18:00": "conflict", "19:00": "maybe" } },
    };
    const result = rankBestTimes({
      aggregate: aggregate(answers, ["2026-11-06"], slots),
      dateColumns: cols(["2026-11-06"]),
      timeSlots: slots,
      slotMinutes: 60,
      durationMinutes: 60,
      today: "2026-11-01",
    });
    expect(result.map((r) => r.slots[0])).toEqual(["19:00", "20:00", "18:00"]);
  });

  it("scores a multi-slot event by its weakest slot and doesn't offer overlapping runs", () => {
    const answers: Answers = {
      A: { "2026-11-06": { "18:00": "available", "19:00": "available", "20:00": "available" } },
      B: { "2026-11-06": { "18:00": "available", "19:00": "available", "20:00": "conflict" } },
    };
    const result = rankBestTimes({
      aggregate: aggregate(answers, ["2026-11-06"], slots),
      dateColumns: cols(["2026-11-06"]),
      timeSlots: slots,
      slotMinutes: 60,
      durationMinutes: 120,
      today: "2026-11-01",
    });
    // 18–20 suits both. 19–21 overlaps it, so it isn't listed separately.
    expect(result).toEqual([
      {
        date: "2026-11-06",
        slots: ["18:00", "19:00"],
        canMakeIt: 2,
        preferred: 0,
        conflictNames: [],
        maybeNames: [],
        unfilledNames: [],
      },
    ]);
  });

  it("skips past dates and times nobody can make", () => {
    const answers: Answers = {
      A: { "2026-11-06": { "18:00": "preferred" }, "2026-11-07": { "18:00": "conflict" } },
    };
    const result = rankBestTimes({
      aggregate: aggregate(answers, dates, slots),
      dateColumns: cols(dates),
      timeSlots: slots,
      slotMinutes: 60,
      durationMinutes: 60,
      today: "2026-11-07",
    });
    expect(result).toEqual([]);
  });

  it("ranks whole days for all-day events and caps the list", () => {
    const days = ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-07"];
    const answers: Answers = {
      A: Object.fromEntries(days.map((d) => [d, { [ALL_DAY_SLOT]: "available" as const }])),
      B: { "2026-11-05": { [ALL_DAY_SLOT]: "preferred" } },
    };
    const result = rankBestTimes({
      aggregate: aggregate(answers, days, [ALL_DAY_SLOT]),
      dateColumns: cols(days),
      timeSlots: [ALL_DAY_SLOT],
      slotMinutes: 60,
      durationMinutes: 120,
      today: "2026-11-01",
    });
    expect(result).toHaveLength(5);
    expect(result[0]).toMatchObject({ date: "2026-11-05", slots: [ALL_DAY_SLOT], canMakeIt: 2, preferred: 1 });
    expect(result.slice(1).map((r) => r.date)).toEqual(["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04"]);
    expect(result[1].unfilledNames).toEqual(["B"]);
  });
});

describe("addMinutesToSlot", () => {
  it("adds minutes and wraps past midnight", () => {
    expect(addMinutesToSlot("18:00", 90)).toBe("19:30");
    expect(addMinutesToSlot("23:30", 60)).toBe("00:30");
  });
});

describe("rankBestTimes past midnight", () => {
  it("treats slots after midnight as continuing the evening", () => {
    const slots = ["23:00", "00:00", "01:00"];
    const answers: Answers = {
      A: { "2026-11-06": { "23:00": "available", "00:00": "available", "01:00": "conflict" } },
    };
    const [best] = rankBestTimes({
      aggregate: aggregate(answers, ["2026-11-06"], slots),
      dateColumns: cols(["2026-11-06"]),
      timeSlots: slots,
      slotMinutes: 60,
      durationMinutes: 120,
      today: "2026-11-01",
    });
    expect(best.slots).toEqual(["23:00", "00:00"]);
    expect(addMinutesToSlot(best.slots[1], 60)).toBe("01:00");
  });
});
