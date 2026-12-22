import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton, PageHeader } from "@/components/ui";
import { getUser } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { ProfileScreen } from "@/modules/profile/profile-screen";
import { getMyProfile } from "@/modules/profile/server/profile-service";

export const metadata: Metadata = { title: "โปรไฟล์ของฉัน" };

export default function MePage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <PageHeader title="โปรไฟล์ของฉัน" />
      <Suspense fallback={<Skeleton className="h-80 max-w-lg" />}>
        <Me />
      </Suspense>
    </div>
 );
}

async function Me() {
  const profile = await getMyProfile(await createClient(), await getUser());
  return <ProfileScreen initial={profile} />;
}
