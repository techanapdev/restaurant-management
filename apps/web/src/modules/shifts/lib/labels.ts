import type { Attendance } from "@rm/restaurant";

const at = (day: string) => new Date(`${day}T12:00:00+07:00`);
export const dayMonth = (day: string) => at(day).toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: "Asia/Bangkok" });
export const fullDay = (day: string) => at(day).toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "short", timeZone: "Asia/Bangkok" });

/** What happened with a planned shift, and how much it asks for attention. Nothing to say about a plan still ahead. */
export function attendanceLabel(a: Attendance): { text: string; tone: "success" | "warn" | "danger" | "info" } | null {
  switch (a.state) {
    case "planned": return null;
    case "waiting": return { text: "ยังไม่ลงเวลา", tone: "warn" };
    case "absent": return { text: "ไม่ได้ลงเวลา", tone: "danger" };
    case "missed": return { text: "ลืมลงเวลาออก", tone: "danger" };
    case "working": return a.late > 0 ? { text: `ทำอยู่ · สาย ${a.late} น.`, tone: "warn" } : { text: "ทำอยู่", tone: "info" };
    case "done": return a.late > 0 ? { text: `สาย ${a.late} น.`, tone: "warn" } : { text: "มาตามกะ", tone: "success" };
  }
}
