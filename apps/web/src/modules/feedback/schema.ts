import { z } from "zod";
import { Id } from "@/lib/schemas";

export const TokenParams = z.object({ token: Id });
export const BillParams = z.object({ billId: Id });
export const DaysQuery = z.object({ from: z.iso.date(), to: z.iso.date() });
export type DaysQuery = z.infer<typeof DaysQuery>;

export const AnswerBody = z.object({
  score: z.number().int().min(1).max(5),
  comment: z.string().trim().max(500, "ไม่เกิน 500 ตัวอักษร").optional(),
});
export type AnswerBody = z.infer<typeof AnswerBody>;
export const FeedbackSettingsBody = z.object({ enabled: z.boolean() });

/** What a receipt's link shows. closed: too late, cancelled, or the shop stopped asking. */
export interface FeedbackPage {
  shop: { name: string; theme: unknown; logoUrl: string | null; coverUrl: string | null };
  branch: { name: string; theme: unknown };
  at: string;
  state: "open" | "done" | "closed";
}

export interface FeedbackAnswer {
  billId: string;
  score: number;
  comment: string | null;
  at: string;
  /** Table or counter label. */
  place: string | null;
}

export interface BranchFeedback {
  enabled: boolean;
  /** Bills paid in the period, answered or not. */
  bills: number;
  /** Answers with score 1, 2, 3, 4, 5. */
  scores: number[];
  /** By the day of the meal; days without answers are left out. */
  days: Array<{ day: string; count: number; average: number; low: number }>;
  answers: FeedbackAnswer[];
}
