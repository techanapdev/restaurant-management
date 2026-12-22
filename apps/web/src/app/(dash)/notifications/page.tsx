import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import { NotificationsScreen } from "@/modules/notifications/notifications-screen";
import { listMyNotifications } from "@/modules/notifications/server/notification-service";

export const metadata: Metadata = { title: "การแจ้งเตือน" };

export default function NotificationsPage() {
  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">การแจ้งเตือน</h1>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <List />
      </Suspense>
    </>
  );
}

async function List() {
  return <NotificationsScreen items={await listMyNotifications(await createClient())} />;
}
