import { Suspense } from "react";
import type { Metadata } from "next";
import { PageHeader, Skeleton } from "@/components/ui";
import { requireRequestHandler } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { RequestSearch } from "@/modules/requests/schema";
import { listRequests } from "@/modules/requests/server/requests-service";
import { RequestList } from "@/modules/requests/ui/request-list";

export const metadata: Metadata = { title: "คำขอจากร้าน" };

export default function RequestsPage({ searchParams }: PageProps<"/requests">) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <PageHeader title="คำขอจากร้าน" description="ร้านใหม่จากหน้าเว็บ และร้านในระบบที่ขอให้ติดต่อกลับ" />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Requests searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Requests({ searchParams }: Pick<PageProps<"/requests">, "searchParams">) {
  await requireRequestHandler();
  const search = RequestSearch.parse(await searchParams);
  return <RequestList data={await listRequests(await createClient(), search)} search={search} />;
}
