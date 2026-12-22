import { describe, expect, it } from "vitest";
import { isPinAccountEmail, pinAccountEmail, pinProblem } from "./index";

describe("pinProblem", () => {
  it.each(["4071", "58263", "902817"])("accepts %s", (pin) => expect(pinProblem(pin)).toBeNull());
  it.each(["123", "1234567", "12a4", "", " 4071"])("rejects the format of %j", (pin) => expect(pinProblem(pin)).toBe("format"));
  it.each(["0000", "111111", "1234", "3456", "987654", "6543"])("rejects easy %s", (pin) => expect(pinProblem(pin)).toBe("weak"));
});

describe("PIN account email", () => {
  const id = "00000000-0000-0000-0000-00000000009c";
  it("round-trips", () => expect(isPinAccountEmail(pinAccountEmail(id))).toBe(true));
  it("does not match real addresses", () => {
    expect(isPinAccountEmail("cashier@demo.local")).toBe(false);
    expect(isPinAccountEmail(`pin-${id}@pin.local.evil.com`)).toBe(false);
    expect(isPinAccountEmail(null)).toBe(false);
  });
});
