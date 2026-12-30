import { describe, expect, it } from "vitest";
import { generateTimeSlots } from "./constants";

describe("generateTimeSlots", () => {
  it("only emits slots that fit inside the window", () => {
    expect(generateTimeSlots("17:00", "22:00", 45)).toEqual(["17:00", "17:45", "18:30", "19:15", "20:00", "20:45"]);
    expect(generateTimeSlots("17:00", "22:00", 60)).toEqual(["17:00", "18:00", "19:00", "20:00", "21:00"]);
    expect(generateTimeSlots("17:00", "17:30", 60)).toEqual([]);
  });

  it("runs past midnight when the end is earlier than the start", () => {
    expect(generateTimeSlots("22:00", "02:00", 60)).toEqual(["22:00", "23:00", "00:00", "01:00"]);
    expect(generateTimeSlots("23:00", "00:30", 30)).toEqual(["23:00", "23:30", "00:00"]);
    expect(generateTimeSlots("17:00", "00:00", 120)).toEqual(["17:00", "19:00", "21:00"]);
    expect(generateTimeSlots("20:00", "20:00", 60)).toEqual([]);
  });
});
