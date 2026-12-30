import { describe, expect, it } from "vitest";
import { isUuid } from "./uuid";

describe("isUuid", () => {
  it("accepts UUIDs in either case", () => {
    expect(isUuid(crypto.randomUUID())).toBe(true);
    expect(isUuid("3F2504E0-4F89-11D3-9A0C-0305E82C3301")).toBe(true);
  });

  it("rejects anything else", () => {
    for (const value of ["new", "", "3f2504e0-4f89-11d3-9a0c-0305e82c330", "3f2504e0-4f89-11d3-9a0c-0305e82c3301x", null, undefined, 42]) {
      expect(isUuid(value)).toBe(false);
    }
  });
});
