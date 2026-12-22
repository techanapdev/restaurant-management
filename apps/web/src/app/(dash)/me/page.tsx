import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton } from "@/components/ui";
import { getUser } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { ProfileScreen } from "@/modules/profile/profile-screen";
import { getMyProfile } from "@/modules/profile/server/profile-service";

export const metadata: Metadata = { title: "โปรไฟล์ของฉัน" };

export default function MePage() {
  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">โปรไฟล์ของฉัน</h1>
      <Suspense fallback={<Skeleton className="h-80 max-w-lg" />}>
        <Me />
      </Suspense>
    </>
  );
}

async function Me() {
  const profile = await getMyProfile(await createClient(), await getUser());
  return <ProfileScreen initial={profile} />;
}
