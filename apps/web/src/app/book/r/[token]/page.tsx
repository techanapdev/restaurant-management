import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Skeleton } from "@/components/ui";
import { ManageBookingScreen } from "@/modules/reservations/manage-booking-screen";
import { TokenParams } from "@/modules/reservations/schema";

// The customer's own booking link: private, never indexed.
export const metadata: Metadata = { title: "การจองของคุณ", robots: { index: false, follow: false }, referrer: "no-referrer" };

type Props = PageProps<"/book/r/[token]">;

export default function ManageBookingPage({ params }: Props) {
  return (
    <Suspense fallback={<div className="mx-auto max-w-md px-4 py-12"><Skeleton className="h-56" /></div>}>
      <Manage params={params} />
    </Suspense>
  );
}

async function Manage({ params }: { params: Props["params"] }) {
  const parsed = TokenParams.safeParse(await params);
  if (!parsed.success) notFound();
  return <ManageBookingScreen token={parsed.data.token} />;
}
