"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { nextKitchenStatus } from "@rm/restaurant";
import { createClient } from "@/lib/supabase/client";
import { fetchKitchenItems, updateKitchenItem } from "../api-client";
import type { KitchenItem } from "../schema";

const POLL_MS = 30_000;
const DEBOUNCE_MS = 300;

type Live = "connecting" | "live" | "polling";

/**
 * Open kitchen items for a branch/station. Supabase Realtime pushes changes
 * (RLS limits them to this branch); polling every 30 s covers a dropped socket.
 */
export function useKitchenItems(branchId: string, station: string | undefined) {
  const [items, setItems] = useState<KitchenItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState<Live>("connecting");
  const refreshRef = useRef<() => void>(() => {});

  useEffect(() => {
    let cancelled = false;
    let debounce: ReturnType<typeof setTimeout> | undefined;

    const refresh = () => {
      fetchKitchenItems(branchId, station).then(
        (next) => {
          if (cancelled) return;
          setItems(next);
          setError(null);
        },
        (err: unknown) => {
          if (!cancelled) setError(err instanceof Error ? err.message : "โหลดออร์เดอร์ไม่ได้");
        },
      );
    };
    refreshRef.current = refresh;

    refresh();
    const poll = setInterval(refresh, POLL_MS);
    // Realtime must join with the user's token: joined as anon, RLS (rightly)
    // delivers nothing. Load the session from cookies before subscribing.
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | null = null;
    void supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      if (!data.session) return setLive("polling");
      void supabase.realtime.setAuth(data.session.access_token);
      channel = supabase
        .channel(`kitchen:${branchId}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "order_items", filter: `branch_id=eq.${branchId}` }, () => {
          clearTimeout(debounce);
          debounce = setTimeout(refresh, DEBOUNCE_MS);
        })
        // "live" only once Postgres changes are actually flowing, not just the socket.
        .on("system", {}, (msg: { extension?: string; status?: string }) => {
          if (msg.extension === "postgres_changes") setLive(msg.status === "ok" ? "live" : "polling");
        })
        .subscribe((status) => {
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") setLive("polling");
        });
    });

    return () => {
      cancelled = true;
      clearInterval(poll);
      clearTimeout(debounce);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [branchId, station]);

  const reload = useCallback(() => refreshRef.current(), []);

  /** One-tap bump with optimistic update; reverts (reloads) if the server refuses. */
  const bump = useCallback(
    async (item: KitchenItem) => {
      const next = nextKitchenStatus(item.status);
      if (next !== "preparing" && next !== "ready" && next !== "served") return;
      setItems((list) =>
        (list ?? []).map((i) => (i.id === item.id ? { ...i, status: next } : i)).filter((i) => i.status !== "served"),
      );
      try {
        await updateKitchenItem(item.id, { status: next });
      } catch (err) {
        setError(err instanceof Error ? err.message : "อัปเดตไม่สำเร็จ");
        reload();
      }
    },
    [reload],
  );

  return { items, error, live, bump, reload };
}
