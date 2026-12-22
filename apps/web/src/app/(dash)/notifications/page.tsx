import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton, PageHeader } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import { NotificationsScreen } from "@/modules/notifications/notifications-screen";
import { listMyNotifications } from "@/modules/notifications/server/notification-service";

export const metadata: Metadata = { title: "การแจ้งเตือน" };

export default function NotificationsPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <PageHeader title="การแจ้งเตือน" />
      <Suspense fallback={<Skeleton className="h-64" />}>
        <List />
      </Suspense>
    </div>
 );
}

async function List() {
  return <NotificationsScreen items={await listMyNotifications(await createClient())} />;
}
