"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { searchRank } from "@rm/platform/search";
import * as searchApi from "../api-client";
import type { SearchEntry } from "../schema";

const KIND_ORDER = { action: 0, page: 1, shop: 2, dish: 3 } as const;

const NONE: SearchEntry[] = [];

/**
 * What the search box shows. The shop's list comes from the server when the box opens; typing
 * filters it in the browser, so results come at once.
 * `everywhere` are entries known without asking the server (other shops, the user's own pages).
 */
export function useSearch({ tenantId, branchId, everywhere, open }: {
  tenantId: string | null;
  /** The branch whose pages come first before anything is typed. */
  branchId: string | null;
  everywhere: SearchEntry[];
  open: boolean;
}) {
  const [query, setQuery] = useState("");
  /** Per shop: its entries, or why they didn't load. */
  const [indexes, setIndexes] = useState<Record<string, SearchEntry[] | { error: string }>>({});
  const [attempt, setAttempt] = useState(0);
  const current = tenantId ? indexes[tenantId] : undefined;

  // Fetched each time the box opens, so a dish added a minute ago is there; meanwhile the last
  // list shows at once.
  useEffect(() => {
    if (!open || !tenantId) return;
    const ctrl = new AbortController();
    searchApi.getSearchIndex(tenantId, ctrl.signal).then(
      ({ entries }) => setIndexes((now) => ({ ...now, [tenantId]: entries })),
      (err: unknown) => {
        if (ctrl.signal.aborted) return;
        const error = err instanceof Error ? err.message : "โหลดไม่สำเร็จ";
        setIndexes((now) => (Array.isArray(now[tenantId]) ? now : { ...now, [tenantId]: { error } }));
      },
    );
    return () => ctrl.abort();
  }, [open, tenantId, attempt]);

  const shopEntries = !tenantId ? NONE : Array.isArray(current) ? current : null;
  const error = current && !Array.isArray(current) ? current.error : null;
  const retry = useCallback(() => {
    if (tenantId) setIndexes((now) => Object.fromEntries(Object.entries(now).filter(([id]) => id !== tenantId)));
    setAttempt((n) => n + 1);
  }, [tenantId]);

  const results = useMemo(() => {
    const all = [...(shopEntries ?? []), ...everywhere];
    if (query.trim()) return searchRank(all, query, 50);
    // Nothing typed yet: this branch's screens and pages, then the rest; dishes only when asked for.
    const here = (e: SearchEntry) => (branchId && e.href.includes(`/b/${branchId}`) ? 0 : 1);
    return all
      .filter((e) => e.kind !== "dish")
      .map((e, i) => ({ e, i }))
      .sort((a, b) => KIND_ORDER[a.e.kind] - KIND_ORDER[b.e.kind] || here(a.e) - here(b.e) || a.i - b.i)
      .slice(0, 30)
      .map(({ e }) => e);
  }, [shopEntries, everywhere, query, branchId]);

  const reset = useCallback(() => setQuery(""), []);
  return { query, setQuery, reset, retry, results, loading: shopEntries === null && !error, error };
}
