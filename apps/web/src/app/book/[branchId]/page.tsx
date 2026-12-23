import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Skeleton } from "@/components/ui";
import { Id } from "@/lib/schemas";
import { BookingScreen } from "@/modules/reservations/booking-screen";
import { BranchParams } from "@/modules/reservations/schema";
import { bookingBranchName } from "@/modules/reservations/server/booking-service";

// Customer page: no login. The shop shares this link; it stays out of search engines.
export const metadata: Metadata = { title: "จองโต๊ะ", robots: { index: false, follow: false } };

type Props = PageProps<"/book/[branchId]">;

export default function BookPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<div className="mx-auto max-w-xl space-y-4 px-4 py-8"><Skeleton className="h-12" /><Skeleton className="h-64" /></div>}>
      <Book params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Book({ params, searchParams }: Props) {
  await connection();
  const parsed = BranchParams.safeParse(await params);
  if (!parsed.success) notFound();
  const name = await bookingBranchName(parsed.data.branchId);
  if (!name) notFound();
  // Opened from a shop's member page in LINE: go back there after booking.
  const member = Id.safeParse((await searchParams).member);
  return <BookingScreen memberOf={member.success ? member.data : null} branchId={parsed.data.branchId} branchName={name} />;
}
