"use client";
import { useEffect, useState } from "react";
import * as membersApi from "../api-client";
import type { CustomerPage, MemberSearch } from "../schema";

export const EVERYONE: MemberSearch = { search: "", birthMonth: null, gender: null, marketing: null, tier: null, page: 1 };
const same = (a: MemberSearch, b: MemberSearch) => (Object.keys(a) as Array<keyof MemberSearch>).every((k) => a[k] === b[k]);

/** The members page: the first page comes with the page itself (`initial`); searches and later pages are asked for. */
export function useMemberSearch(tenantId: string, initial: CustomerPage) {
  const [query, setQuery] = useState(EVERYONE);
  const [found, setFound] = useState<{ query: MemberSearch; page: CustomerPage } | null>(null);
  const [failed, setFailed] = useState<{ query: MemberSearch; message: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const first = same(query, EVERYONE);

  // `initial` is new after every change on the page (points, erasing), so results load again.
  useEffect(() => {
    if (first) return;
    const stop = new AbortController();
    const wait = setTimeout(() => {
      membersApi.searchMembers(tenantId, query, stop.signal)
        .then((page) => { setFound({ query, page }); setFailed(null); })
        .catch((err: unknown) => { if (!stop.signal.aborted) setFailed({ query, message: err instanceof Error ? err.message : "ค้นหาไม่สำเร็จ" }); });
    }, 300);
    return () => { clearTimeout(wait); stop.abort(); };
  }, [tenantId, query, first, initial, attempt]);

  const error = !first && failed?.query === query ? failed.message : null;
  return {
    query,
    /** Changing a filter goes back to the first page. */
    filter: (change: Partial<MemberSearch>) => setQuery((q) => ({ ...q, page: 1, ...change })),
    page: first ? initial : (found?.page ?? initial),
    loading: !first && found?.query !== query && error === null,
    error,
    retry: () => { setFailed(null); setAttempt((n) => n + 1); },
  };
}
