/** Lead values shared by server and client code (no zod here: client bundles stay small). */

/**
 * Version of the short notice shown above the landing contact form (LEAD_NOTICE). Bump it
 * whenever the wording changes; each lead stores the version the person agreed to.
 */
export const LEAD_NOTICE_VERSION = "lead-2026-12";

/** What the person is told before sending, next to the consent box (PDPA s.23). */
export const LEAD_NOTICE = [
  "เราใช้ข้อมูลนี้เพื่อติดต่อกลับเรื่องการใช้บริการเท่านั้น ไม่ส่งต่อให้ผู้อื่น",
  "เก็บไว้ไม่เกิน 1 ปีนับจากครั้งสุดท้ายที่เราติดต่อกัน แล้วลบทิ้ง",
  "ขอดู แก้ไข หรือลบข้อมูลได้ทุกเมื่อ โดยแจ้งทีมงานที่ติดต่อคุณ",
] as const;

export const LEAD_STATUSES = ["new", "contacted", "won", "lost"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const LEAD_STATUS_TH: Record<LeadStatus, string> = {
  new: "ใหม่",
  contacted: "ติดต่อแล้ว",
  won: "ปิดการขาย",
  lost: "ไม่สนใจ",
};
