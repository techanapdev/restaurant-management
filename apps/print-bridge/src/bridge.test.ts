import { describe, expect, it, vi } from "vitest";
import { printWaitingJobs } from "./bridge";
import { columns, isPrivateIPv4, jobContent, jobText, serverUrlProblem, type PrintJob } from "./jobs";

const kitchen = (host = "192.168.1.50", width: 58 | 80 = 80) => ({
  id: "j1",
  kind: "kitchen" as const,
  target: { host, port: 9100, width, name: "ครัวร้อน" },
  payload: {
    station: "ครัวร้อน", where: "โต๊ะ T1", orderRef: "AB12", at: "2026-12-22T05:00:00Z", note: null,
    items: [{ qty: 2, name: "ผัดกะเพรา", note: "ไม่เผ็ด" }],
  },
}) satisfies PrintJob;

const tableQr = (width: 58 | 80 = 80, path = "/q/0f8fad5b-d9cb-469f-a165-70867728950e"): PrintJob => ({
  id: "q1",
  kind: "table_qr",
  target: { host: "192.168.1.50", port: 9100, width, name: "ใบเสร็จ" },
  payload: { path, label: "A1+A2", shop: "ร้านทดสอบ", branch: "สยาม", at: "2026-12-23T05:00:00Z" },
});

describe("jobContent", () => {
  it("prints a visit's code as a link to the app, with the table's name", () => {
    const [head, code, foot] = jobContent(tableQr(58), "https://pos.example.com");
    expect(head).toContain("โต๊ะ A1+A2");
    expect(code).toEqual({ qr: "https://pos.example.com/q/0f8fad5b-d9cb-469f-a165-70867728950e", size: 6 });
    expect(foot).toContain("ใช้ได้จนกว่าจะปิดโต๊ะ");
    expect(jobContent(tableQr(80), "https://pos.example.com")[1]).toMatchObject({ size: 8 });
  });
  it("refuses anything that is not an ordering code", () => {
    expect(() => jobContent(tableQr(80, "//evil.example"), "https://pos.example.com")).toThrow();
  });
  it("puts a receipt's rating code under its text", () => {
    const receipt = (feedbackPath?: string): PrintJob => ({ ...kitchen(undefined, 58), kind: "receipt", payload: { text: "ใบเสร็จ", feedbackPath } });
    const [text, code] = jobContent(receipt("/r/0f8fad5b-d9cb-469f-a165-70867728950e"), "https://pos.example.com");
    expect(text).toMatch(/^ใบเสร็จ[\s\S]*ให้คะแนนมื้อนี้/);
    expect(code).toMatchObject({ qr: "https://pos.example.com/r/0f8fad5b-d9cb-469f-a165-70867728950e" });
    expect(jobContent(receipt(), "https://pos.example.com")).toEqual(["ใบเสร็จ"]);
    expect(jobContent(receipt("//evil.example"), "https://pos.example.com")).toEqual(["ใบเสร็จ"]);
  });
  it("leaves other jobs as text", () => {
    expect(jobContent(kitchen(), "https://pos.example.com")).toEqual([jobText(kitchen())]);
  });
});

describe("jobText", () => {
  it("lays kitchen tickets out for the paper width", () => {
    const text = jobText(kitchen());
    expect(text).toContain(" 2 x ผัดกะเพรา");
    expect(text).toContain("* ไม่เผ็ด");
    expect(text).toContain("#AB12");
    expect(text.split("\n")[1]).toHaveLength(columns(80));
    expect(jobText(kitchen(undefined, 58)).split("\n")[1]).toHaveLength(32);
  });
  it("prints the marks the server puts on a moved slip", () => {
    const job = kitchen(undefined, 58);
    expect(jobText({ ...job, payload: { ...job.payload, station: "สำรองจาก: ครัวร้อน (อาจซ้ำ)" } })).toContain("สำรองจาก: ครัวร้อน (อาจซ้ำ)");
  });
  it("prints documents as the cashier's device formatted them", () => {
    expect(jobText({ ...kitchen(), kind: "receipt", payload: { text: "ใบเสร็จ" } })).toBe("ใบเสร็จ");
    expect(jobText({ ...kitchen(), kind: "z_report", payload: { text: "สรุปปิดรอบ" } })).toBe("สรุปปิดรอบ");
  });
});

describe("isPrivateIPv4", () => {
  it.each([["192.168.1.50", true], ["10.0.0.9", true], ["172.20.1.1", true], ["172.32.0.1", false],
    ["8.8.8.8", false], ["printer.local", false], ["192.168.1.300", false]])("%s → %s", (host, ok) => {
    expect(isPrivateIPv4(host)).toBe(ok);
  });
});

describe("printWaitingJobs", () => {
  it("prints each job and reports success", async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    const finish = vi.fn().mockResolvedValue(undefined);
    expect(await printWaitingJobs({ claim: async () => [kitchen()], finish, send, codePage: 26, serverUrl: "https://pos.example.com" })).toBe(1);
    expect(send).toHaveBeenCalledWith("192.168.1.50", 9100, expect.any(Uint8Array));
    expect(finish).toHaveBeenCalledWith("j1", true);
  });
  it("never writes a visit's code to the log", async () => {
    const lines: string[] = [];
    await printWaitingJobs({ claim: async () => [tableQr()], finish: async () => undefined, send: async () => undefined, codePage: 26, serverUrl: "https://pos.example.com", log: (m) => lines.push(m) });
    expect(lines.join()).toContain("printed table_qr");
    expect(lines.join()).not.toContain("0f8fad5b");
  });
  it("reports a printer failure without stopping the round", async () => {
    const send = vi.fn().mockRejectedValueOnce(new Error("ECONNREFUSED")).mockResolvedValue(undefined);
    const finish = vi.fn().mockResolvedValue(undefined);
    await printWaitingJobs({ claim: async () => [kitchen(), { ...kitchen("192.168.1.51"), id: "j2" }], finish, send, codePage: 26, serverUrl: "https://pos.example.com" });
    expect(finish).toHaveBeenCalledWith("j1", false, "ECONNREFUSED");
    expect(finish).toHaveBeenCalledWith("j2", true);
  });
  it("does not wait on a printer that just failed for each of its jobs", async () => {
    const send = vi.fn().mockRejectedValue(new Error("timeout"));
    const finish = vi.fn().mockResolvedValue(undefined);
    await printWaitingJobs({ claim: async () => [kitchen(), { ...kitchen(), id: "j2" }], finish, send, codePage: 26, serverUrl: "https://pos.example.com" });
    expect(send).toHaveBeenCalledTimes(1);
    expect(finish).toHaveBeenCalledWith("j2", false, "timeout");
  });
  it("never reports a printed slip as failed when the server cannot be reached", async () => {
    const finish = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
    await printWaitingJobs({ claim: async () => [kitchen()], finish, send: async () => undefined, codePage: 26, serverUrl: "https://pos.example.com", wait: async () => undefined });
    expect(finish.mock.calls).toEqual([["j1", true], ["j1", true]]);
  });
  it("refuses printer addresses outside the shop network", async () => {
    const send = vi.fn();
    const finish = vi.fn().mockResolvedValue(undefined);
    await printWaitingJobs({ claim: async () => [kitchen("8.8.8.8")], finish, send, codePage: 26, serverUrl: "https://pos.example.com" });
    expect(send).not.toHaveBeenCalled();
    expect(finish).toHaveBeenCalledWith("j1", false, expect.stringContaining("ไม่ใช่ IP ในร้าน"));
  });
});

describe("serverUrlProblem", () => {
  it.each([
    ["https://pos.example.com", true],
    ["http://localhost:3000", true],
    ["http://127.0.0.1:3000", true],
    ["http://pos.example.com", false],
    ["http://192.168.1.10:3000", false],
    ["ftp://pos.example.com", false],
    ["not a url", false],
  ])("%s ok=%s", (url, ok) => {
    expect(serverUrlProblem(url) === null).toBe(ok);
  });
});
