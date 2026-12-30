import { describe, expect, it } from "vitest";
import { MAX_GRID_CELLS, isIsoDate, validateSettings, type BandSettingsInput } from "./band-validation";

const base: BandSettingsInput = {
  name: "Fall Tour",
  scheduleType: "date_time",
  startDate: "2026-11-01",
  endDate: "2026-11-30",
  activeDays: [0, 1, 2, 3, 4, 5, 6],
  timeSlotStart: "17:00",
  timeSlotEnd: "22:00",
  timeSlotMinutes: 60,
  eventDurationMinutes: 120,
  locationType: "tbd",
  timezone: "America/New_York",
};

function errorsFor(changes: Partial<BandSettingsInput>) {
  return validateSettings({ ...base, ...changes });
}

describe("validateSettings", () => {
  it("accepts a normal event", () => {
    expect(validateSettings(base)).toEqual([]);
  });

  it("accepts a full year of all-day dates", () => {
    expect(errorsFor({ scheduleType: "date_only", startDate: "2026-01-01", endDate: "2027-01-01" })).toEqual([]);
  });

  it("caps the date range at 366 days", () => {
    const errors = errorsFor({ scheduleType: "date_only", startDate: "2026-01-01", endDate: "2027-01-02" });
    expect(errors).toEqual([expect.stringMatching(/at most 366 days/)]);
  });

  it("caps the number of grid cells", () => {
    // 90 days x 96 fifteen-minute slots.
    const errors = errorsFor({
      startDate: "2026-01-01",
      endDate: "2026-03-31",
      timeSlotStart: "00:00",
      timeSlotEnd: "23:59",
      timeSlotMinutes: 15,
    });
    expect(errors).toEqual([expect.stringMatching(/boxes for each member/)]);
    // The same range with hourly evening slots is fine.
    expect(errorsFor({ startDate: "2026-01-01", endDate: "2026-03-31" })).toEqual([]);
    expect(MAX_GRID_CELLS).toBeGreaterThanOrEqual(366 * 6);
  });

  it("only counts active days towards the grid size", () => {
    const longRange = { startDate: "2026-01-01", endDate: "2026-12-31", timeSlotStart: "08:00", timeSlotEnd: "22:00", timeSlotMinutes: 30 };
    expect(errorsFor(longRange)).toHaveLength(1);
    expect(errorsFor({ ...longRange, activeDays: [6] })).toEqual([]);
  });

  it("rejects days of the week that aren't 0-6 integers", () => {
    for (const activeDays of [[7], [-1], [1.5], ["1" as unknown as number]]) {
      expect(errorsFor({ activeDays })).toEqual(["Invalid day of week."]);
    }
    expect(errorsFor({ activeDays: [] })).toEqual(["Pick at least one day of the week."]);
  });

  it("only allows time zones from the list", () => {
    expect(errorsFor({ timezone: "Mars/Olympus_Mons" })).toEqual(["Pick a time zone from the list."]);
    expect(errorsFor({ timezone: "UTC" })).toEqual([]);
  });

  it("rejects dates that don't exist", () => {
    expect(errorsFor({ endDate: "2026-02-30" })).toEqual(["Invalid end date."]);
  });

  it("caps the description and location", () => {
    expect(errorsFor({ description: "x".repeat(1001) })).toHaveLength(1);
    expect(errorsFor({ location: "x".repeat(201) })).toHaveLength(1);
    expect(errorsFor({ description: "x".repeat(1000), location: "x".repeat(200) })).toEqual([]);
  });
});

describe("isIsoDate", () => {
  it("accepts real dates only", () => {
    expect(isIsoDate("2028-02-29")).toBe(true);
    expect(isIsoDate("2027-02-29")).toBe(false);
    expect(isIsoDate("2026-1-01")).toBe(false);
    expect(isIsoDate(undefined)).toBe(false);
  });
});

describe("time window", () => {
  it("must fit at least one slot", () => {
    expect(errorsFor({ timeSlotStart: "17:00", timeSlotEnd: "17:30", timeSlotMinutes: 60 })).toEqual([
      expect.stringMatching(/shorter than one time slot/),
    ]);
  });

  it("can run past midnight, but can't start and end at the same time", () => {
    expect(errorsFor({ timeSlotStart: "20:00", timeSlotEnd: "02:00", timeSlotMinutes: 60 })).toEqual([]);
    expect(errorsFor({ timeSlotStart: "17:00", timeSlotEnd: "00:00", timeSlotMinutes: 60 })).toEqual([]);
    expect(errorsFor({ timeSlotStart: "20:00", timeSlotEnd: "20:00", timeSlotMinutes: 60 })).toEqual([
      "Start and end times can't be the same.",
    ]);
  });
});
