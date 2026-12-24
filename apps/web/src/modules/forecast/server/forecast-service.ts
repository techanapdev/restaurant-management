import "server-only";
import type { Database } from "@rm/db";
import { forecastDay, HISTORY_DAYS, pastError, type SalesHistory } from "@rm/restaurant";
import type { SupabaseClient } from "@supabase/supabase-js";
import { unwrap } from "@/lib/api/route";
import type { BranchForecast } from "../schema";

/** What to expect on `day` from the days before `today`; the database checks report.read. */
export async function branchForecast(db: SupabaseClient<Database>, branchId: string, day: string, today: string): Promise<BranchForecast> {
  const history = unwrap(await db.rpc("sales_history", { p_branch: branchId, p_before: today, p_days: HISTORY_DAYS })) as unknown as SalesHistory;
  const found = forecastDay(history, day, today);
  if (!found) return { day, forecast: null, dishes: [], ingredients: null, past: null };
  const { dishes, ...forecast } = found;
  return { day, forecast, dishes, ingredients: history.ingredients, past: pastError(history, today) };
}
