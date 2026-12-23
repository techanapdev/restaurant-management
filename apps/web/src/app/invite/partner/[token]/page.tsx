import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Skeleton } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/login/actions";
import { InviteAuthForm } from "@/modules/access/ui/invite-auth-form";
import { PartnerInvitationScreen } from "@/modules/partners/partner-invitation-screen";
import { PartnerTokenParams } from "@/modules/partners/schema";
import { getPartnerInvitation } from "@/modules/partners/server/partner-service";

export const metadata: Metadata = { title: "คำเชิญเข้าทีมพาร์ตเนอร์", robots: { index: false } };

type Props = PageProps<"/invite/partner/[token]">;

export default function PartnerInvitePage({ params }: Props) {
  return (
    <main className="mx-auto mt-16 max-w-lg px-4">
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Invite params={params} />
      </Suspense>
    </main>
  );
}

async function Invite({ params }: Pick<Props, "params">) {
  const parsed = PartnerTokenParams.safeParse(await params);
  if (!parsed.success) notFound();
  const { token } = parsed.data;
  const supabase = await createClient();
  const [invitation, { data }] = await Promise.all([getPartnerInvitation(supabase, token), supabase.auth.getClaims()]);
  if (!invitation) notFound();
  return (
    <PartnerInvitationScreen token={token} invitation={invitation} signOut={signOut}
      signedInEmail={(data?.claims?.email as string | undefined) ?? null}
      authForm={<InviteAuthForm token={token} email={invitation.email} team />} />
  );
}
