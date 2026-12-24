import { time } from "@/lib/format";
import type { Delivery } from "../schema";

const REASONS: Record<string, string> = {
  timeout: "ปลายทางไม่ตอบใน 10 วินาที", address: "ที่อยู่ใช้ไม่ได้", private_address: "ที่อยู่ชี้ไปเครือข่ายภายใน จึงไม่ส่ง",
  enotfound: "หาโดเมนไม่พบ", econnrefused: "ปลายทางไม่รับการเชื่อมต่อ", econnreset: "ปลายทางตัดการเชื่อมต่อ", internal: "ระบบเราขัดข้อง",
  cert_has_expired: "ใบรับรองของปลายทางหมดอายุ",
};

/** What happened to a message, in a few words. */
export function deliveryNote(d: Pick<Delivery, "status" | "httpStatus" | "error" | "nextAt" | "attempts">): string {
  if (d.status === "sent") return "";
  const why = d.httpStatus !== null ? `ปลายทางตอบ ${d.httpStatus}` : d.error ? (REASONS[d.error] ?? "ติดต่อปลายทางไม่ได้") : "";
  return d.status === "queued" && d.attempts > 0 ? `${why} · ลองใหม่ ${time(d.nextAt)}` : why;
}
