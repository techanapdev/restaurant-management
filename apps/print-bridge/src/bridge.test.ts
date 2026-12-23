import { describe, expect, it, vi } from "vitest";
import { printWaitingJobs } from "./bridge";
import { columns, isPrivateIPv4, jobText, serverUrlProblem, type PrintJob } from "./jobs";

const kitchen = (host = "192.168.1.50", width: 58 | 80 = 80): PrintJob => ({
  id: "j1",
  kind: "kitchen",
  target: { host, port: 9100, width, name: "ครัวร้อน" },
  payload: {
    station: "ครัวร้อน", where: "โต๊ะ T1", orderRef: "AB12", at: "2026-12-22T05:00:00Z", note: null,
    items: [{ qty: 2, name: "ผัดกะเพรา", note: "ไม่เผ็ด" }],
  },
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
    expect(await printWaitingJobs({ claim: async () => [kitchen()], finish, send, codePage: 26 })).toBe(1);
    expect(send).toHaveBeenCalledWith("192.168.1.50", 9100, expect.any(Uint8Array));
    expect(finish).toHaveBeenCalledWith("j1", true);
  });
  it("reports a printer failure without stopping the round", async () => {
    const send = vi.fn().mockRejectedValueOnce(new Error("ECONNREFUSED")).mockResolvedValue(undefined);
    const finish = vi.fn().mockResolvedValue(undefined);
    await printWaitingJobs({ claim: async () => [kitchen(), { ...kitchen("192.168.1.51"), id: "j2" }], finish, send, codePage: 26 });
    expect(finish).toHaveBeenCalledWith("j1", false, "ECONNREFUSED");
    expect(finish).toHaveBeenCalledWith("j2", true);
  });
  it("does not wait on a printer that just failed for each of its jobs", async () => {
    const send = vi.fn().mockRejectedValue(new Error("timeout"));
    const finish = vi.fn().mockResolvedValue(undefined);
    await printWaitingJobs({ claim: async () => [kitchen(), { ...kitchen(), id: "j2" }], finish, send, codePage: 26 });
    expect(send).toHaveBeenCalledTimes(1);
    expect(finish).toHaveBeenCalledWith("j2", false, "timeout");
  });
  it("never reports a printed slip as failed when the server cannot be reached", async () => {
    const finish = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
    await printWaitingJobs({ claim: async () => [kitchen()], finish, send: async () => undefined, codePage: 26, wait: async () => undefined });
    expect(finish.mock.calls).toEqual([["j1", true], ["j1", true]]);
  });
  it("refuses printer addresses outside the shop network", async () => {
    const send = vi.fn();
    const finish = vi.fn().mockResolvedValue(undefined);
    await printWaitingJobs({ claim: async () => [kitchen("8.8.8.8")], finish, send, codePage: 26 });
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
