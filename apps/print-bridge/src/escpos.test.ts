import { describe, expect, it } from "vitest";
import { encodeTis620, escposDocument, escposQr } from "./escpos";

describe("encodeTis620", () => {
  it("maps Thai to TIS-620 and keeps ASCII", () => {
    expect([...encodeTis620("กข A1\n")]).toEqual([0xa1, 0xa2, 0x20, 0x41, 0x31, 0x0a]);
  });
  it("keeps tone marks and vowels as their own bytes (the printer stacks them)", () => {
    // ก ้ า → 0xA1 0xE9 0xD2
    expect([...encodeTis620("ก้า")]).toEqual([0xa1, 0xe9, 0xd2]);
  });
  it("prints option separators and dashes as ASCII", () => {
    expect(new TextDecoder().decode(encodeTis620("Tea · less – 2×"))).toBe("Tea - less - 2x");
  });
  it("replaces anything else with ? and drops CR", () => {
    expect([...encodeTis620("฿€\r\n")]).toEqual([0xdf, 0x3f, 0x0a]);
  });
});

describe("escposDocument", () => {
  it("resets, selects the code page, prints, feeds and cuts", () => {
    const doc = [...escposDocument("ก", { codePage: 26 })];
    expect(doc.slice(0, 5)).toEqual([0x1b, 0x40, 0x1b, 0x74, 26]);
    expect(doc).toContain(0xa1);
    expect(doc.slice(-4)).toEqual([0x1d, 0x56, 0x42, 0x03]);
  });
  it("prints kitchen tickets tall and can beep", () => {
    const doc = [...escposDocument("x", { codePage: 26, tall: true, beep: true })];
    expect(doc.slice(5, 8)).toEqual([0x1d, 0x21, 0x01]);
    expect(doc.slice(-4)).toEqual([0x1b, 0x42, 0x02, 0x02]);
  });
});

describe("escposQr", () => {
  it("sends model, size, correction, data and print, centred", () => {
    expect(escposQr({ qr: "https://a.b/q/1", size: 6 })).toEqual([
      0x1b, 0x61, 1,
      0x1d, 0x28, 0x6b, 4, 0, 0x31, 0x41, 0x32, 0,
      0x1d, 0x28, 0x6b, 3, 0, 0x31, 0x43, 6,
      0x1d, 0x28, 0x6b, 3, 0, 0x31, 0x45, 0x31,
      0x1d, 0x28, 0x6b, 18, 0, 0x31, 0x50, 0x30, ...Buffer.from("https://a.b/q/1"),
      0x1d, 0x28, 0x6b, 3, 0, 0x31, 0x51, 0x30,
      0x0a, 0x1b, 0x61, 0,
    ]);
  });
  it("writes long data's length in two bytes", () => {
    const bytes = escposQr({ qr: "a".repeat(260), size: 6 });
    expect(bytes.slice(28, 36)).toEqual([0x1d, 0x28, 0x6b, 7, 1, 0x31, 0x50, 0x30]);
  });
  it("refuses data that could carry printer commands", () => {
    expect(() => escposQr({ qr: "a\u001b@", size: 6 })).toThrow();
    expect(() => escposQr({ qr: "", size: 6 })).toThrow();
  });
  it("goes between text in one document", () => {
    const doc = [...escposDocument(["A", { qr: "x", size: 6 }, "B"], { codePage: 26 })];
    expect(doc.indexOf(0x41, 8)).toBeLessThan(doc.lastIndexOf(0x42));
    expect(doc.slice(-4)).toEqual([0x1d, 0x56, 0x42, 0x03]);
  });
});
