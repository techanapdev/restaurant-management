"use client";
import { useEffect, useRef, useState } from "react";
import { fetchHistory } from "../api-client";
import type { HistoryFilter, HistoryPage } from "../schema";

/** The list so far, and the next page on request. Remount (key) when the filter changes. */
export function useHistory(tenantId: string, filter: HistoryFilter, first: HistoryPage) {
  const [page, setPage] = useState(first);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  async function loadMore() {
    if (page.next === null || loading) return;
    const request = new AbortController();
    abort.current = request;
    setLoading(true);
    setError(null);
    try {
      const more = await fetchHistory(tenantId, filter, page.next, request.signal);
      setPage((p) => ({ rows: [...p.rows, ...more.rows], next: more.next }));
    } catch (err) {
      if (!request.signal.aborted) setError(err instanceof Error ? err.message : "โหลดต่อไม่สำเร็จ");
    } finally {
      if (!request.signal.aborted) setLoading(false);
    }
  }

  return { rows: page.rows, hasMore: page.next !== null, loading, error, loadMore };
}
