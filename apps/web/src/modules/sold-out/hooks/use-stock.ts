"use client";
import { useCallback, useMemo, useState } from "react";
import type { StockState } from "@rm/restaurant";
import { useActionRunner } from "@/hooks/use-action-runner";
import { useLiveQuery } from "@/hooks/use-live-query";
import { fetchMenu } from "@/modules/pos/api-client";
import { setSoldOut } from "../api-client";
import type { StockItem } from "../schema";

/** The branch menu with what is sold out, kept live, and the one-tap change. */
export function useStock(branchId: string, onChanged?: () => void) {
  const { data: menu, error, setError, reload } = useLiveQuery(
    `sold-out:${branchId}`,
    (signal) => fetchMenu(branchId, signal),
    { channel: `sold-out:${branchId}`, tables: ["menu_item_branch_overrides"], filter: `branch_id=eq.${branchId}` },
  );
  const after = useCallback(() => {
    reload();
    onChanged?.();
  }, [reload, onChanged]);
  const { busy, run } = useActionRunner(setError, after);
  const [changing, setChanging] = useState<string | null>(null);

  const items = useMemo<StockItem[] | null>(
    () =>
      menu && [
        ...(menu.soldOutItems ?? []).map((i) => ({ ...pick(i), state: i.today ? ("today" as const) : ("until_back" as const) })),
        ...menu.items.map((i) => ({ ...pick(i), state: "available" as const })),
      ],
    [menu],
  );

  const set = (menuItemId: string, state: StockState) => {
    setChanging(menuItemId);
    void run(() => setSoldOut(branchId, menuItemId, state));
  };

  return { items, categories: menu?.categories ?? [], error, reload, set, changing: busy ? changing : null };
}

const pick = ({ menuItemId, categoryId, name }: Omit<StockItem, "state">) => ({ menuItemId, categoryId, name });
