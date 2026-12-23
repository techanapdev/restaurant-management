"use client";
import { useCallback, useEffect, useRef, useState, type SetStateAction } from "react";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";

export type LiveState = "connecting" | "live" | "polling";

export interface LiveSource {
  /** Unique channel name, e.g. `floor:<branchId>`. */
  channel: string;
  /** Tables whose changes should trigger a reload (all filtered the same way). */
  tables: string[];
  /** Postgres changes filter, e.g. `branch_id=eq.<id>`. */
  filter: string;
}

const DEBOUNCE_MS = 300;

/**
 * Load data, then keep it fresh: reload when Supabase Realtime reports a change
 * (RLS limits what is delivered) and poll as a fallback for dropped sockets.
 * `key` identifies the query; when it changes the data reloads.
 */
export function useLiveQuery<T>(
  key: string,
  load: (signal: AbortSignal) => Promise<T>,
  source: LiveSource | null,
  pollMs = 30_000,
) {
  // Data is stored with the key it was loaded for: after the key changes (another
  // station, branch or table) the old rows are never shown as the new query's.
  const [loaded, setLoaded] = useState<{ key: string; data: T } | null>(null);
  const data = loaded?.key === key ? loaded.data : null;
  const setData = useCallback(
    (next: SetStateAction<T | null>) =>
      setLoaded((prev) => {
        const current = prev?.key === key ? prev.data : null;
        const value = typeof next === "function" ? (next as (p: T | null) => T | null)(current) : next;
        return value === null ? null : { key, data: value };
      }),
    [key],
  );
  // A failed load clears itself on the next good one; an error set from outside
  // (a change the user made that was refused) stays until it is set again,
  // otherwise the reload that follows every change would wipe it at once.
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState<LiveState>(source ? "connecting" : "polling");
  const loadRef = useRef(load);
  const refreshRef = useRef<() => void>(() => {});

  useEffect(() => {
    loadRef.current = load;
  });

  useEffect(() => {
    let cancelled = false;
    let ctrl: AbortController | null = null;
    let debounce: ReturnType<typeof setTimeout> | undefined;

    const refresh = () => {
      ctrl?.abort();
      ctrl = new AbortController();
      loadRef.current(ctrl.signal).then(
        (next) => {
          if (cancelled) return;
          setLoaded({ key, data: next });
          setLoadError(null);
        },
        (err: unknown) => {
          if (cancelled || (err instanceof DOMException && err.name === "AbortError")) return;
          setLoadError(err instanceof Error ? err.message : "โหลดข้อมูลไม่ได้");
        },
      );
    };
    refreshRef.current = refresh;
    refresh();
    const poll = setInterval(refresh, pollMs);

    // Realtime must join with the user's token: joined as anon, RLS delivers
    // nothing. Load the session from cookies before subscribing. The Supabase
    // client is loaded only here, after the first render, so it stays out of
    // the screens' initial JavaScript; polling covers the moment before.
    let supabase: SupabaseClient | null = null;
    let channel: RealtimeChannel | null = null;
    if (source) {
      void import("@/lib/supabase/client").then(async ({ createClient }) => {
        if (cancelled) return;
        supabase = createClient() as unknown as SupabaseClient;
        const { data: auth } = await supabase.auth.getSession();
        if (cancelled || !supabase) return;
        if (!auth.session) return setLive("polling");
        void supabase.realtime.setAuth(auth.session.access_token);
        const onChange = () => {
          clearTimeout(debounce);
          debounce = setTimeout(refresh, DEBOUNCE_MS);
        };
        let ch = supabase.channel(source.channel);
        for (const table of source.tables) {
          ch = ch.on("postgres_changes", { event: "*", schema: "public", table, filter: source.filter }, onChange);
        }
        channel = ch
          // "live" only once Postgres changes actually flow, not just the socket.
          .on("system", {}, (msg: { extension?: string; status?: string }) => {
            if (msg.extension === "postgres_changes") setLive(msg.status === "ok" ? "live" : "polling");
          })
          .subscribe((status) => {
            if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") setLive("polling");
          });
      });
    }

    return () => {
      cancelled = true;
      ctrl?.abort();
      clearInterval(poll);
      clearTimeout(debounce);
      if (supabase && channel) void supabase.removeChannel(channel);
    };
    // The source is described by its channel name; key covers the query.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, source?.channel, pollMs]);

  const reload = useCallback(() => refreshRef.current(), []);
  return { data, setData, error: error ?? loadError, setError, live, reload };
}
