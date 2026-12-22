import { toBaht } from "@rm/restaurant";
import { Icon, LinkButton, Skeleton } from "@/components/ui";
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

/** Plans from the catalogue (`plans` table); the middle one is highlighted when there are three. */
export function Pricing({ plans }: { plans: readonly PublicPlan[] | null }) {
  return (
    <section id="pricing" className="scroll-mt-20 border-t border-stone-200 py-16 md:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeading eyebrow="แพ็กเกจ" title="ทุกแพ็กเกจได้ทุกฟีเจอร์">
          ต่างกันที่จำนวนสาขา เพิ่มสาขาภายหลังได้โดยเปลี่ยนแพ็กเกจ
        </SectionHeading>
        {plans && plans.length > 0 ? <PlanCards plans={plans} /> : <NoPrices />}
      </div>
    </section>
  );
}

function PlanCards({ plans }: { plans: readonly PublicPlan[] }) {
  const featured = plans.length === 3 ? plans[1].key : null;
  return (
    <>
      <ul className="mt-12 grid gap-4 md:grid-cols-3">
        {plans.map((p) => {
          const isFeatured = p.key === featured;
          const saved = monthsSaved(p);
          return (
            <li
              key={p.key}
              className={
                isFeatured
                  ? "relative flex flex-col rounded-xl border-2 border-brand-600 bg-white p-6 shadow-card"
                  : "flex flex-col rounded-xl border border-stone-200 bg-white p-6 shadow-card"
              }
            >
              {isFeatured && (
                <span className="absolute -top-3 left-6 rounded-full bg-brand-700 px-2.5 py-0.5 text-xs font-medium text-white">เหมาะกับร้านที่กำลังขยายสาขา</span>
              )}
              <h3 className="text-lg font-semibold text-stone-900">{p.name}</h3>
              <p className="mt-1 text-sm text-stone-500">สูงสุด {num(p.branchQuota)} สาขา</p>
              <p className="mt-5">
                <span className="text-4xl font-semibold tracking-tight text-stone-900 tabular-nums">{price(p.monthly)}</span>
                <span className="text-stone-500"> / เดือน</span>
              </p>
              <p className="mt-1 text-sm text-stone-500">
                หรือ {price(p.yearly)} / ปี{saved > 0 && <span className="font-medium text-emerald-700"> (ประหยัด {saved} เดือน)</span>}
              </p>
              <ul className="mt-6 flex-1 space-y-2 text-sm text-stone-700">
                {[`ใช้ได้ ${num(p.branchQuota)} สาขา`, "POS จอครัว QR บุฟเฟต์ สมาชิก ครบทุกฟีเจอร์", `ทดลองฟรี ${TRIAL_DAYS} วัน ไม่ต้องใส่บัตร`].map((line) => (
                  <li key={line} className="flex gap-2">
                    <Icon name="check" size={16} className="mt-0.5 text-emerald-700" />
                    {line}
                  </li>
                ))}
              </ul>
              <div className="mt-6">
                <LinkButton href={`/signup?plan=${encodeURIComponent(p.key)}`} variant={isFeatured ? "primary" : "secondary"} size="lg" className="w-full">
                  เริ่มทดลองแพ็กเกจนี้
                </LinkButton>
                <ChoosePlan planKey={p.key}>หรือให้ทีมงานติดต่อกลับ</ChoosePlan>
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-6 text-sm text-stone-500">ทีมงานยืนยันราคา ภาษี และเงื่อนไขการชำระเงินกับคุณอีกครั้งก่อนครบกำหนดทดลอง</p>
    </>
  );
}

/** Prices could not be loaded (or none are published): still give a way forward. */
function NoPrices() {
  return (
    <div className="mt-12 flex flex-col items-start gap-4 rounded-xl border border-dashed border-stone-300 bg-white/60 p-6 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-stone-700">ขอดูราคาและแพ็กเกจที่เหมาะกับจำนวนสาขาของคุณได้จากทีมงาน</p>
      <LinkButton href="#contact" variant="primary">ขอราคา</LinkButton>
    </div>
  );
}

export function PricingSkeleton() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
      <Skeleton className="h-8 w-64" />
      <div className="mt-12 grid gap-4 md:grid-cols-3">
        <Skeleton className="h-96" /><Skeleton className="h-96" /><Skeleton className="h-96" />
      </div>
    </div>
  );
}
