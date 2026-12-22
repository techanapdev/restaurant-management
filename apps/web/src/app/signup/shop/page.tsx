import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { publicPlans } from "@/modules/leads/server/leads-service";
import { hasOwnTrial, publicShopTypes, shopDraft } from "@/modules/signup/server/signup-service";
import { SignupForm } from "@/modules/signup/ui/signup-form";
import { openTrialShop } from "../actions";
import { FormSkeleton, SignupShell, Unavailable } from "@/modules/signup/ui/signup-shell";

export const metadata: Metadata = { title: "เปิดร้านทดลอง", robots: { index: false } };

/** After confirming the email (or when a signed-in account has no shop yet): create the trial shop. */
export default function OpenShopPage() {
  return (
    <SignupShell title="เปิดร้านทดลอง" subtitle="ตรวจชื่อร้านและแพ็กเกจ แล้วเริ่มใช้งานได้เลย">
      <Suspense fallback={<FormSkeleton />}>
        <OpenShop />
      </Suspense>
    </SignupShell>
  );
}

async function OpenShop() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");
  if (await hasOwnTrial(supabase, data.user.id)) redirect("/home");

  const [shopTypes, plans] = await Promise.all([publicShopTypes(), publicPlans()]);
  if (!shopTypes || !plans) return <Unavailable />;
  const draft = shopDraft(data.user.user_metadata);
  return <SignupForm action={openTrialShop} withAccount={false} shopTypes={shopTypes} plans={plans} initial={draft} />;
}
