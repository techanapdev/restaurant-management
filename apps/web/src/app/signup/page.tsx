import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { publicPlans } from "@/modules/leads/server/leads-service";
import { TRIAL_DAYS } from "@/modules/signup/constants";
import { publicShopTypes } from "@/modules/signup/server/signup-service";
import { SignupForm } from "@/modules/signup/ui/signup-form";
import { FormSkeleton, SignupShell, Unavailable } from "@/modules/signup/ui/signup-shell";
import { signUp } from "./actions";

export const metadata: Metadata = {
  title: `ทดลองใช้ฟรี ${TRIAL_DAYS} วัน`,
  description: "สมัครและเปิดร้านทดลองได้เองในไม่กี่นาที ไม่ต้องใส่บัตร",
  alternates: { canonical: "/signup" },
};

export default function SignupPage({ searchParams }: PageProps<"/signup">) {
  return (
    <SignupShell title={`ทดลองใช้ฟรี ${TRIAL_DAYS} วัน`} subtitle="สมัครแล้วเปิดร้านได้ทันที ไม่ต้องใส่บัตร ใช้ได้ครบทุกฟีเจอร์">
      <Suspense fallback={<FormSkeleton />}>
        <Signup searchParams={searchParams} />
      </Suspense>
    </SignupShell>
  );
}

async function Signup({ searchParams }: { searchParams: PageProps<"/signup">["searchParams"] }) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (data?.claims) redirect("/signup/shop");

  const [{ plan }, shopTypes, plans] = await Promise.all([searchParams, publicShopTypes(), publicPlans()]);
  if (!shopTypes || !plans) return <Unavailable />;
  const planKey = typeof plan === "string" && plans.some((p) => p.key === plan) ? plan : undefined;
  return <SignupForm action={signUp} withAccount shopTypes={shopTypes} plans={plans} initial={{ planKey }} />;
}
