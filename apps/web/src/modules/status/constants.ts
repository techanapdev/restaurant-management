import type { PartKey, Severity } from "./schema";

export const SEVERITY: Record<Severity, { label: string; tone: "info" | "warn" | "danger" }> = {
  maintenance: { label: "ปิดปรับปรุง", tone: "info" },
  degraded: { label: "ใช้ได้บางส่วน", tone: "warn" },
  outage: { label: "ใช้งานไม่ได้", tone: "danger" },
};

export const PARTS: Record<PartKey, { label: string; down: string }> = {
  app: { label: "เว็บและ POS", down: "เปิดหน้าใหม่ไม่ได้ เครื่องที่เปิด POS ค้างไว้รับออร์เดอร์ต่อได้" },
  database: { label: "ออร์เดอร์ บิล และรายงาน", down: "POS เก็บออร์เดอร์ไว้ในเครื่องและส่งให้เมื่อกลับมา" },
  login: { label: "เข้าสู่ระบบ", down: "คนที่เข้าระบบอยู่แล้วใช้ต่อได้ อย่าเพิ่งออกจากระบบ" },
  images: { label: "รูปเมนูและไฟล์แนบ", down: "ขายได้ตามปกติ แต่รูปอาจไม่ขึ้น" },
};

/** Screens say they are there every minute; the bridge asks for work every few seconds. */
export const SCREEN_ONLINE_MS = 3 * 60_000;
export const BRIDGE_ONLINE_MS = 60_000;
