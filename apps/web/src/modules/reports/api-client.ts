import { api } from "@/lib/api/client";
import type { DaysQuery, DishSales, OrderLine, OrderLinesPage } from "./schema";

export const getMenuProfit = (branchId: string, q: DaysQuery) =>
  api<DishSales[]>(`/branches/${branchId}/menu-profit?${new URLSearchParams(q)}`);

/** Every order line of these days, page after page. */
export async function getAllOrderLines(branchId: string, q: DaysQuery): Promise<OrderLine[]> {
  const rows: OrderLine[] = [];
  let next: OrderLinesPage["next"] = null;
  do {
    const page: OrderLinesPage = await api<OrderLinesPage>(`/branches/${branchId}/order-lines?${new URLSearchParams({ ...q, ...next })}`);
    rows.push(...page.rows);
    next = page.next;
  } while (next);
  return rows;
}
