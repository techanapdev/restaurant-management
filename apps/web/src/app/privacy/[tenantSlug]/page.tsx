import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { memberPrivacyNotice } from "@rm/platform/privacy";
import { Skeleton } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import { PrivacyPageParams } from "@/modules/members/schema";
import { privacyNoticeInfo } from "@/modules/members/server/members-service";

// Customer page: no login. Shows the shop's member privacy notice (PDPA).
export const metadata: Metadata = { title: "ประกาศความเป็นส่วนตัว", robots: { index: false, follow: false } };

export default function PrivacyNoticePage({ params }: PageProps<"/privacy/[tenantSlug]">) {
  return (
    <main className="mx-auto max-w-2xl px-4 py-8 sm:py-12">
      <Suspense fallback={<NoticeSkeleton />}>
        <Notice params={params} />
      </Suspense>
    </main>
  );
}

function NoticeSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-8 w-3/4" />
      <Skeleton className="h-28" />
      <Skeleton className="h-64" />
    </div>
  );
}

async function Notice({ params }: { params: PageProps<"/privacy/[tenantSlug]">["params"] }) {
  const parsed = PrivacyPageParams.safeParse(await params);
  if (!parsed.success) notFound();
  const shop = await privacyNoticeInfo(await createClient(), parsed.data.tenantSlug);
  if (!shop) notFound();
  const notice = memberPrivacyNotice(shop);

  return (
    <article className="space-y-6 text-stone-800">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-stone-900">{notice.title}</h1>
        <p className="mt-1 text-sm text-stone-500">ฉบับ {notice.version}</p>
      </header>
      <ul className="list-disc space-y-1.5 rounded-xl bg-white p-5 pl-9 ring-1 ring-stone-200">
        {notice.summary.map((line) => <li key={line}>{line}</li>)}
      </ul>
      {notice.sections.map((s) => (
        <section key={s.heading}>
          <h2 className="font-semibold text-stone-900">{s.heading}</h2>
          {s.body.map((p) => <p key={p} className="mt-1.5 text-stone-700">{p}</p>)}
        </section>
      ))}
    </article>
  );
}
