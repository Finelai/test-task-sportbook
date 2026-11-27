import { describe, expect, it } from "vitest";
import { normalizeAmount } from "./money";

describe("normalizeAmount", () => {
  it.each(["10", "10.0", "10.00"])("normalizes %s", (input) => {
    expect(normalizeAmount(input)).toBe("10.00");
  });
  it.each(["0", "0.00", "-1", "1.001", "", "abc"])("rejects %s", (input) => {
    expect(normalizeAmount(input)).toBeNull();
  });
  it("preserves large amounts without floating point conversion", () => {
    expect(normalizeAmount("999999999999999999999999.1")).toBe(
      "999999999999999999999999.10",
    );
  });
});
