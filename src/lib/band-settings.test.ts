import { describe, expect, it } from "vitest";
import { describeSchedule } from "./band-settings";

const now = new Date(2026, 5, 15);
const all = [0, 1, 2, 3, 4, 5, 6];

describe("describeSchedule", () => {
  it("leaves the year off a range inside the current year", () => {
    expect(describeSchedule({ startDate: "2026-11-01", endDate: "2026-11-30", activeDays: all }, now)).toBe("Nov 1 – Nov 30");
    expect(describeSchedule({ startDate: "2026-11-01", endDate: "2026-11-01", activeDays: all }, now)).toBe("Nov 1");
  });

  it("shows the year for another year", () => {
    expect(describeSchedule({ startDate: "2027-03-01", endDate: "2027-03-20", activeDays: all }, now)).toBe(
      "Mar 1 – Mar 20, 2027"
    );
    expect(describeSchedule({ startDate: "2025-03-01", endDate: "2025-03-01", activeDays: all }, now)).toBe("Mar 1, 2025");
  });

  it("shows both years for a range that crosses New Year", () => {
    expect(describeSchedule({ startDate: "2026-12-30", endDate: "2027-01-26", activeDays: [5, 6] }, now)).toBe(
      "Dec 30, 2026 – Jan 26, 2027, Fri/Sat"
    );
  });
});
