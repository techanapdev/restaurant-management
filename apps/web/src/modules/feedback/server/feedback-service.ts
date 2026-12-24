import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { unwrap } from "@/lib/api/route";
import type { BranchFeedback, DaysQuery } from "../schema";

type Db = SupabaseClient<Database>;

/** Ratings of a branch's meals (report.read), at most 92 days at a time. */
export async function branchFeedback(db: Db, branchId: string, days: DaysQuery): Promise<BranchFeedback> {
  return unwrap(await db.rpc("branch_feedback", { p_branch: branchId, p_from: days.from, p_to: days.to })) as unknown as BranchFeedback;
}

/** The bill's rating code (bill.settle), made the first time it is asked for. */
export async function billFeedbackLink(db: Db, billId: string): Promise<{ token: string | null }> {
  return { token: unwrap(await db.rpc("bill_feedback_link", { p_bill: billId })) };
}

export async function setFeedback(db: Db, branchId: string, enabled: boolean) {
  unwrap(await db.rpc("set_feedback", { p_branch: branchId, p_enabled: enabled }));
  return { branchId };
}
