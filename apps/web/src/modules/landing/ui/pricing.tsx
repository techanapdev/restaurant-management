import { toBaht } from "@rm/restaurant";
import { LinkButton, Skeleton } from "@/components/ui";
import { num } from "@/lib/format";
import type { PublicPlan } from "@/modules/leads/schema";
import { ChoosePlan } from "@/modules/leads/ui/choose-plan";
import { TRIAL_DAYS } from "@/modules/signup/constants";
import { SectionHeading } from "./sections";

const price = (satang: number) => `฿${num(toBaht(satang))}`;

/** Months free when paying yearly, if the yearly price is a whole number of months less. */
const monthsSaved = (p: PublicPlan) => {
  if (p.monthly <= 0) return 0;
  const months = 12 - p.yearly / p.monthly;
  return Number.isInteger(months) && months > 0 ? months : 0;
};

/** Plans from the catalogue (`plans` table). They differ only in branches, so that and the price is all there is to compare. */
export function Pricing({ plans }: { plans: readonly PublicPlan[] | null }) {
  return (
    <section id="pricing" aria-labelledby="pricing-title" className="scroll-mt-16 border-t border-stone-200 py-16 md:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeading id="pricing-title" title="ราคาตามจำนวนสาขา">
          ทุกแพ็กเกจใช้ได้ครบทุกฟีเจอร์ เพิ่มสาขาภายหลังได้โดยเปลี่ยนแพ็กเกจ
        </SectionHeading>
        {plans && plans.length > 0 ? <PlanCards plans={plans} /> : <NoPrices />}
      </div>
    </section>
  );
}

function PlanCards({ plans }: { plans: readonly PublicPlan[] }) {
  const main = plans.length === 3 ? plans[1].key : null;
  return (
    <>
      <ul className="mt-8 grid gap-px overflow-hidden rounded-2xl border border-stone-300 bg-stone-300 md:auto-cols-fr md:grid-flow-col">
        {plans.map((p) => {
          const saved = monthsSaved(p);
          return (
            <li key={p.key} className="flex flex-col bg-white p-6">
              <h3 className="font-semibold text-stone-900">{p.name}</h3>
              <p className="text-stone-700">สูงสุด {num(p.branchQuota)} สาขา</p>
              <p className="mt-5 text-stone-700">
                <span className="text-3xl font-semibold text-stone-900 tabular-nums">{price(p.monthly)}</span> / เดือน
              </p>
              <p className="mt-1 text-sm text-stone-600">
                หรือ {price(p.yearly)} / ปี{saved > 0 && ` (ประหยัด ${saved} เดือน)`}
              </p>
              <div className="mt-6">
                <LinkButton href={`/signup?plan=${encodeURIComponent(p.key)}`} variant={p.key === main ? "primary" : "secondary"} size="lg" className="w-full">
                  เริ่มทดลองแพ็กเกจนี้
                </LinkButton>
                <ChoosePlan planKey={p.key}>หรือให้ทีมงานติดต่อกลับ</ChoosePlan>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-sm text-stone-600">
        ทดลองฟรี {TRIAL_DAYS} วันทุกแพ็กเกจ ไม่ต้องใส่บัตร ทีมงานยืนยันราคา ภาษี และเงื่อนไขการชำระเงินกับคุณอีกครั้งก่อนครบกำหนดทดลอง
      </p>
    </>
  );
}

/** Prices could not be loaded (or none are published): still give a way forward. */
function NoPrices() {
  return (
    <div className="mt-8 flex flex-col items-start gap-4 rounded-xl border border-stone-300 p-6 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-stone-700">ขอดูราคาและแพ็กเกจที่เหมาะกับจำนวนสาขาของคุณได้จากทีมงาน</p>
      <LinkButton href="#contact" variant="primary">ขอราคา</LinkButton>
    </div>
  );
}

export function PricingSkeleton() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-20">
      <Skeleton className="h-8 w-64" />
      <div className="mt-8 grid gap-4 md:grid-cols-3">
        <Skeleton className="h-96" /><Skeleton className="h-96" /><Skeleton className="h-96" />
      </div>
    </div>
  );
}
