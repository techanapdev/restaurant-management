import "server-only";
import type { McpServer } from "@modelcontextprotocol/server";
import { menuEngineering, rankDishes, type OrderedRow } from "@rm/restaurant";
import { z } from "zod";
import { Id } from "@/lib/schemas";
import { answer } from "./mcp-answer";
import { openRpc } from "./open-api-service";

/*
 * Why customers come back, how groups behave and which dishes earn. The database only gives counts;
 * groups of fewer than five members are left out there.
 */

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const DAY = 86_400_000;
const shift = (date: string, days: number) => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);

export function registerInsightTools(server: McpServer, hash: string, period: z.ZodRawShape) {
  server.registerTool("returning_customers", {
    title: "ลูกค้ากลับมาซ้ำ", annotations: READ_ONLY,
    inputSchema: z.object({ branch_id: Id.optional().describe("One branch; leave out for all") }),
    description: "Members over the last 365 days: how often they come, their usual gap between visits, regulars who stopped coming, and what share came back within 30 days by the dish of their first visit (compare with came_back_percent; it goes together, it does not prove the dish is why). Only bills with a member attached are known, so say what part member_bills is of bills. null: fewer than 5 people, not shown. Counts only, no names.",
  }, ({ branch_id }) => answer(() => openRpc<Record<string, unknown>>("api_returning", { p_hash: hash, p_branch: branch_id ?? null })));

  server.registerTool("table_habits", {
    title: "พฤติกรรมของแต่ละโต๊ะ", annotations: READ_ONLY, inputSchema: z.object(period),
    description: "Groups who ate in: by size of the group (average bill, spending per guest, usual minutes at the table), by weekday (1 = Monday) and by hour they sat down. Good for sets, table sizes and staffing.",
  }, (p) => answer(async () => {
    const q = p as { from: string; to: string; branch_id?: string };
    return { from: q.from, to: q.to, ...(await openRpc<Record<string, unknown>>("api_visits", { p_hash: hash, p_branch: q.branch_id ?? null, p_from: q.from, p_to: q.to })) };
  }));

  server.registerTool("menu_performance", {
    title: "เมนูไหนควรดันหรือปรับ", annotations: READ_ONLY, inputSchema: z.object(period),
    description: "Menu engineering: every dish sold with its sales, ingredient cost, margin, food cost percent and change against the same number of days before. class: star (popular, earns well: keep it seen), plowhorse (popular, earns little: raise the price a little or cut cost), puzzle (earns well, sells little: promote or rename), dog (neither: rework or drop). Null without a fully priced recipe; say so, and that recipes are entered under stock.",
  }, (p) => answer(async () => {
    const q = p as { from: string; to: string; branch_id?: string };
    const days = Math.round((Date.parse(q.to) - Date.parse(q.from)) / DAY) + 1;
    const sold = (from: string, to: string) => openRpc<{ rows: OrderedRow[] }>("api_dishes", { p_hash: hash, p_branch: q.branch_id ?? null, p_from: from, p_to: to });
    const [now, before, costs] = await Promise.all([sold(q.from, q.to), sold(shift(q.from, -days), shift(q.from, -1)), openRpc<Array<{ name: string; cost: number }>>("api_dish_costs", { p_hash: hash })]);
    return {
      from: q.from, to: q.to, compared_with: { from: shift(q.from, -days), to: shift(q.from, -1) },
      dishes: menuEngineering(rankDishes(now.rows, "qty"), rankDishes(before.rows, "qty"), new Map(costs.map((c) => [c.name, c.cost]))).slice(0, 150),
    };
  }));

  server.registerTool("market", {
    title: "เทียบกับร้านอื่น", annotations: READ_ONLY, inputSchema: z.object({}),
    description: "Usual prices and popularity of the same dish over at least 10 other shops that share too, last 30 days. open false: not offered yet. joined false: this shop does not take part. Say so plainly and never make up market numbers.",
  }, () => answer(() => openRpc<Record<string, unknown>>("api_market", { p_hash: hash })));
}
