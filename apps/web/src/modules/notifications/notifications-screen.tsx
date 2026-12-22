"use client";
import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { internalPath } from "@rm/platform/http";
import { EmptyState } from "@/components/ui";
import { date, time } from "@/lib/format";
import * as notificationsApi from "./api-client";
import type { AppNotification } from "./schema";

/** My notifications; opening the page marks them read. */
export function NotificationsScreen({ items }: { items: AppNotification[] }) {
  const router = useRouter();
  const unread = items.some((n) => !n.readAt);
  useEffect(() => {
    if (unread) notificationsApi.markAllRead().then(() => router.refresh(), () => undefined);
  }, [unread, router]);

  if (items.length === 0) return <EmptyState title="ยังไม่มีการแจ้งเตือน" />;
  return (
    <ul className="divide-y divide-stone-200 rounded-xl bg-white px-4 ring-1 ring-stone-200">
      {items.map((n) => {
        const href = internalPath(n.link);
        return (
        <li key={n.id} className="py-3">
          <div className="flex items-center gap-2">
            {!n.readAt && (
              <>
                <span aria-hidden className="size-2 rounded-full bg-amber-600" />
                <span className="sr-only">ใหม่</span>
              </>
            )}
            <span className="font-medium">{href ? <Link href={href} className="hover:underline">{n.title}</Link> : n.title}</span>
            <span className="ml-auto text-xs text-stone-500">{date(n.createdAt)} {time(n.createdAt)}</span>
          </div>
          {n.body && <p className="mt-1 text-sm text-stone-600">{n.body}</p>}
        </li>
        );
      })}
    </ul>
  );
}
