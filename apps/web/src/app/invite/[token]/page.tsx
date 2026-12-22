import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Skeleton } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/login/actions";
import { InvitationParams } from "@/modules/access/schema";
import { InvitationScreen } from "@/modules/access/invitation-screen";
import { getInvitation } from "@/modules/access/server/invitation-service";

export const metadata: Metadata = { title: "คำเชิญเข้าร่วมร้าน", robots: { index: false } };

type Props = PageProps<"/invite/[token]">;

export default function InvitePage({ params }: Props) {
  return (
    <main className="mx-auto mt-16 max-w-lg px-4">
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Invite params={params} />
      </Suspense>
    </main>
  );
}

async function Invite({ params }: { params: Props["params"] }) {
  const parsed = InvitationParams.safeParse(await params);
  if (!parsed.success) notFound();
  const supabase = await createClient();
  const [invitation, { data }] = await Promise.all([
    getInvitation(supabase, parsed.data.token).catch(() => null),
    supabase.auth.getClaims(),
  ]);
  if (!invitation) notFound();
  const email = (data?.claims?.email as string | undefined) ?? null;
  return <InvitationScreen token={parsed.data.token} invitation={invitation} signedInEmail={email} signOut={signOut} />;
}
