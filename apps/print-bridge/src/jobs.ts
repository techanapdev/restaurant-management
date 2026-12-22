import { center, formatKitchenTicket, paperColumns } from "@rm/restaurant";

/** What the server hands out (see public.bridge_claim_jobs). */
export interface PrintJob {
  id: string;
  kind: "kitchen" | "receipt" | "test" | "z_report";
  target: { host: string; port: number; width: 58 | 80; name: string };
  payload: Record<string, unknown>;
}

interface KitchenPayload {
  station: string;
  where: string;
  orderRef: string;
  at: string;
  note: string | null;
  items: Array<{ qty: number; name: string; note: string | null }>;
}

export const columns = paperColumns;

/** The text a job prints, laid out for its printer's paper. */
export function jobText(job: PrintJob): string {
  const width = columns(job.target.width);
  switch (job.kind) {
    case "kitchen": {
      const p = job.payload as unknown as KitchenPayload;
      return formatKitchenTicket(
        { station: { key: "", name: p.station, output: "printer" }, items: p.items.map((i, n) => ({ id: String(n), stationKey: null, ...i })) },
        { orderRef: p.orderRef, where: p.where, at: new Date(p.at), note: p.note },
        width,
      );
    }
    case "receipt":
    case "z_report": // end-of-day summary, formatted by the manager's device
      return String(job.payload.text ?? "");
    case "test": {
      const at = new Date(String(job.payload.at)).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" });
      return [
        center("ทดสอบเครื่องพิมพ์", width),
        center(String(job.payload.title ?? ""), width),
        "-".repeat(width),
        String(job.payload.branch ?? ""),
        `${job.target.host}:${job.target.port} - กระดาษ ${job.target.width} มม.`,
        at,
        "ภาษาไทย: กะเพราไก่ ไข่ดาว น้ำแข็ง",
        "1234567890".repeat(Math.ceil(width / 10)).slice(0, width),
      ].join("\n");
    }
  }
}

/** Kitchen tickets print tall and beep; documents print normal size. */
export const jobStyle = (job: PrintJob) => ({ tall: job.kind === "kitchen", beep: job.kind === "kitchen" });

/**
 * Printers live on the shop's own network. Unless told otherwise the bridge
 * refuses anything but private IPv4 addresses, so a wrong (or malicious)
 * printer setting can't make it send data elsewhere.
 */
export function isPrivateIPv4(host: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  const [a, b, c, d] = m.slice(1).map(Number) as [number, number, number, number];
  if ([a, b, c, d].some((n) => n > 255)) return false;
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/**
 * The bridge sends its token on every request, so the server must be HTTPS.
 * Plain HTTP is allowed only to this computer (local development).
 * Returns the problem to show, or null when the URL is fine.
 */
export function serverUrlProblem(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return "RM_URL ไม่ใช่ URL ที่ถูกต้อง";
  }
  if (u.protocol === "https:") return null;
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]";
  if (u.protocol === "http:" && local) return null;
  return "RM_URL ต้องขึ้นต้นด้วย https:// (รหัสของตัวเชื่อมจะถูกส่งไปกับทุกคำขอ)";
}
