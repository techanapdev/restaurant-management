import { z } from "zod";
import type { DishForecast, Forecast, RecipeNeed } from "@rm/restaurant";

export const DayQuery = z.object({ day: z.iso.date() });

export interface BranchForecast {
  day: string;
  /** Null until the branch has been open for a few days. */
  forecast: Omit<Forecast, "dishes"> | null;
  dishes: DishForecast[];
  /** Null without the stock add-on, or for someone who may not see stock. */
  ingredients: RecipeNeed[] | null;
  /** How far the same method was off on the last two weeks. */
  past: { percent: number; days: number } | null;
}
