import { z } from "zod";
import { Id } from "@/lib/schemas";

export const BranchParams = z.object({ branchId: Id });
export const NoticeParams = z.object({ noticeId: Id });
export const ScreenBody = z.object({ screen: z.enum(["pos", "floor", "kitchen"]), deviceId: z.string().min(1).max(64) });

export const SEVERITIES = ["maintenance", "degraded", "outage"] as const;
export type Severity = (typeof SEVERITIES)[number];
export const NoticeBody = z.object({
  title: z.string().trim().min(3, "อย่างน้อย 3 ตัวอักษร").max(120),
  detail: z.string().trim().max(1000).default(""),
  severity: z.enum(SEVERITIES),
  resolved: z.boolean().default(false),
});
export type NoticeBody = z.input<typeof NoticeBody>;

export interface SystemNotice {
  id: string;
  title: string;
  detail: string;
  severity: Severity;
  startedAt: string;
  resolvedAt: string | null;
}
export type PartKey = "app" | "database" | "login" | "images";
export interface SystemStatus {
  checkedAt: string;
  parts: Array<{ key: PartKey; ok: boolean }>;
  /** Null when they could not be read. */
  notices: SystemNotice[] | null;
}

export interface BranchConnection {
  now: string;
  screens: Array<{ screen: "pos" | "floor" | "kitchen"; deviceId: string; lastSeenAt: string }>;
  bridges: Array<{ id: string; name: string; lastSeenAt: string | null }>;
  /** Slips queued for more than a minute. */
  printsWaiting: number;
  printsFailed: number;
  /** Orders today the kitchen got from the POS itself. */
  offlineOrders: number;
}
