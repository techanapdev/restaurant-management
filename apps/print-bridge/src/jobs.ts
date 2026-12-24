import { center, formatKitchenTicket, paperColumns } from "@rm/restaurant";
import type { QrPart } from "./escpos";

/** What the server hands out (see public.bridge_claim_jobs). */
interface JobBase {
  id: string;
  target: { host: string; port: number; width: 58 | 80; name: string };
  payload: Record<string, unknown>;
}
export interface TextJob extends JobBase {
  kind: "kitchen" | "receipt" | "test" | "z_report";
}
/** A visit's ordering code: text around a QR. */
export interface TableQrJob extends JobBase {
  kind: "table_qr";
}
export type PrintJob = TextJob | TableQrJob;

interface KitchenPayload {
  station: string;
  where: string;
  orderRef: string;
  at: string;
  note: string | null;
  items: Array<{ qty: number; name: string; note: string | null }>;
}

/** A visit's ordering code, handed to the guests when they sit down. */
interface TableQrPayload {
  /** "/q/<code>": the app's address goes in front. */
  path: string;
  label: string;
  shop: string;
  branch: string;
  at: string;
}

export const columns = paperColumns;

/** What a job prints. `serverUrl` is the app's address, for the links in QR codes. */
export function jobContent(job: PrintJob, serverUrl: string): Array<string | QrPart> {
  if (job.kind !== "table_qr") {
    const path = job.kind === "receipt" ? job.payload.feedbackPath : undefined;
    if (typeof path !== "string" || !/^\/r\/[0-9a-f-]{36}$/.test(path)) return [jobText(job)];
    // The customer's rating page. A receipt is worth printing even without it.
    return [`${jobText(job)}\n\n${center("ให้คะแนนมื้อนี้", columns(job.target.width))}`, { qr: `${serverUrl}${path}`, size: job.target.width === 58 ? 5 : 6 }];
  }
  const p = job.payload as unknown as TableQrPayload;
  if (!/^\/q\/[0-9a-f-]{36}$/.test(p.path)) throw new Error("QR ของโต๊ะไม่ถูกต้อง");
  const width = columns(job.target.width);
  const at = new Date(p.at).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", dateStyle: "short", timeStyle: "short" });
  return [
    [center(p.shop, width), center(p.branch, width), "", center(`โต๊ะ ${p.label}`, width), center("สแกนเพื่อดูเมนูและสั่งอาหาร", width), ""].join("\n"),
    // About 3 cm on 58 mm paper and 4 cm on 80 mm.
    { qr: `${serverUrl}${p.path}`, size: job.target.width === 58 ? 6 : 8 },
    ["", center("ใช้ได้จนกว่าจะปิดโต๊ะ", width), center(`เปิดโต๊ะ ${at}`, width)].join("\n"),
  ];
}

/** The text of a job that has only text, laid out for its printer's paper. */
export function jobText(job: TextJob): string {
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
