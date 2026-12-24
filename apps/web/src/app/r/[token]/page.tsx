import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Skeleton } from "@/components/ui";
import { FeedbackFormScreen } from "@/modules/feedback/feedback-form-screen";
import { TokenParams } from "@/modules/feedback/schema";

// From a receipt: private, never indexed.
export const metadata: Metadata = { title: "ให้คะแนนมื้อนี้", robots: { index: false, follow: false }, referrer: "no-referrer" };

type Props = PageProps<"/r/[token]">;

export default function FeedbackPage({ params }: Props) {
  return (
    <Suspense fallback={<div className="mx-auto max-w-md px-4 py-8"><Skeleton className="h-80" /></div>}>
      <Form params={params} />
    </Suspense>
  );
}

async function Form({ params }: { params: Props["params"] }) {
  const parsed = TokenParams.safeParse(await params);
  if (!parsed.success) notFound();
  return <FeedbackFormScreen token={parsed.data.token} />;
}
