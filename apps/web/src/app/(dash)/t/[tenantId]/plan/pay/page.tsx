import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PageHeader, Skeleton } from "@/components/ui";
import { isPartnerBilled, requirePermission } from "@/lib/dal";
import { omisePublicKey } from "@/lib/omise/api";
import { Id } from "@/lib/schemas";
import { createClient } from "@/lib/supabase/server";
import { offers } from "@/modules/plans/format";
import { getShopTerms, planChoices } from "@/modules/plans/server/plan-service";
import { PayScreen } from "@/modules/subscription/pay-screen";

export const metadata: Metadata = { title: "ชำระค่าแพ็กเกจ" };

type Props = PageProps<"/t/[tenantId]/plan/pay">;

// Reached with a full page load (plain <a>), so this page's own CSP, which allows Omise.js, applies.
export default function PayPage({ params, searchParams }: Props) {
  return (
    <>
      <PageHeader title="ชำระค่าแพ็กเกจ" />
      <Suspense fallback={<Skeleton className="mx-auto h-96 max-w-lg" />}>
        <Pay params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Pay({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const [{ tenantId }, query] = await Promise.all([params, searchParams]);
  await requirePermission("tenant.update", { tenantId });
  const publicKey = omisePublicKey();
  if (!publicKey || (await isPartnerBilled(tenantId))) redirect(`/t/${tenantId}/plan`);
  const terms = await getShopTerms(await createClient(), tenantId);
  const payment = Id.safeParse(query.payment);
  const plan = (await planChoices(terms)).find((p) => p.key === (query.plan ?? terms.planKey));
  const sold = plan ? offers(plan.due) : [];
  const offer = sold.find((o) => o.key === (query.cycle ?? terms.cycle)) ?? sold[0];
  if (!plan || !offer) notFound();
  return (
    <PayScreen tenantId={tenantId} publicKey={publicKey} paymentId={payment.success ? payment.data : null}
      plan={{ key: plan.key, name: plan.name, amount: offer.amount, cycle: offer.key, unit: plan.perBranch ? { price: plan[offer.key]!, branches: Math.max(terms.openBranches, plan.minBranches) } : null }} />
  );
}
