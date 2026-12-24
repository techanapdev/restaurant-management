import { ADDONS, listedFeatures, monthsSaved } from "@rm/platform/billing";
import { Icon, LinkButton, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { PublicPlan } from "@/modules/leads/schema";
import { ChoosePlan } from "@/modules/leads/ui/choose-plan";
import { AddonList } from "@/modules/plans/ui/addon-list";
import { bahtText, offers, sizeText } from "@/modules/plans/format";
import { TRIAL_DAYS } from "@/modules/signup/constants";
import { SectionHeading } from "./sections";

/** Plans as the platform admins configured them. Features are compared only when the plans differ in them. */
export function Pricing({ plans }: { plans: readonly PublicPlan[] | null }) {
  const differ = (plans ?? []).some((p) => listedFeatures(p.features).some((f) => f.addon || !p.features[f.key]));
  return (
    <section id="pricing" aria-labelledby="pricing-title" className="scroll-mt-16 border-t border-stone-200 py-16 md:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeading id="pricing-title" title={differ ? "แพ็กเกจและราคา" : "ราคาตามจำนวนสาขา"}>
          {differ ? "ขายหน้าร้าน ครัว โต๊ะ เมนู พนักงาน และรายงาน มีในทุกแพ็กเกจ เปลี่ยนแพ็กเกจภายหลังได้"
            : "ทุกแพ็กเกจได้ฟีเจอร์เหมือนกัน เพิ่มสาขาภายหลังได้โดยเปลี่ยนแพ็กเกจ และเลือกส่วนเสริมเพิ่มได้"}
        </SectionHeading>
        {plans && plans.length > 0 ? <PlanCards plans={plans} differ={differ} /> : <NoPrices />}
      </div>
    </section>
  );
}

function PlanCards({ plans, differ }: { plans: readonly PublicPlan[]; differ: boolean }) {
  const main = plans.length === 3 ? plans[1].key : null;
  return (
    <>
      <ul className={cn("mt-8 grid gap-px overflow-hidden rounded-2xl border border-stone-300 bg-white",
        plans.length <= 4 ? "md:auto-cols-fr md:grid-flow-col" : "sm:grid-cols-2 lg:grid-cols-3")}>
        {plans.map((p) => {
          const [first, second] = offers(p);
          const saved = monthsSaved(p.monthly, p.yearly);
          return (
            <li key={p.key} className="flex flex-col bg-white p-6 ring-1 ring-stone-300">
              <h3 className="font-semibold text-stone-900">{p.name}</h3>
              <p className="text-stone-700">{sizeText(p)}</p>
              {first && (
                <p className="mt-5 text-stone-700">
                  <span className="text-3xl font-semibold text-stone-900 tabular-nums">{bahtText(first.amount)}</span> / {p.perBranch && "สาขา / "}{first.per}
                </p>
              )}
              {second && (
                <p className="mt-1 text-sm text-stone-600">
                  หรือ {bahtText(second.amount)} / {p.perBranch && "สาขา / "}{second.per}{saved > 0 && ` (ประหยัด ${saved} เดือน)`}
                </p>
              )}
              {differ && (
                <ul className="mt-5 space-y-1.5 text-sm">
                  <li className="flex items-start gap-2 text-stone-800"><Icon name="check" size={16} className="mt-0.5 shrink-0" />สั่งงานและถามข้อมูลร้านผ่านแอป AI ที่ใช้อยู่</li>
                  {listedFeatures(p.features).map((f) => (
                    <li key={f.key} className={cn("flex items-start gap-2", p.features[f.key] ? "text-stone-800" : "text-stone-500")}>
                      <Icon name={p.features[f.key] ? "check" : "x"} size={16} className="mt-0.5 shrink-0" />
                      <span>{!p.features[f.key] && "ไม่มี"}{f.label}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-auto pt-6">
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
      <Addons plans={plans} />
    </>
  );
}

/** Sold on top of a plan that leaves them out. */
function Addons({ plans }: { plans: readonly PublicPlan[] }) {
  const all = plans.filter((p) => ADDONS.every((a) => p.features[a.key])).map((p) => p.name);
  return (
    <div className="mt-12 grid gap-x-10 gap-y-4 border-t border-stone-300 pt-8 md:grid-cols-[1fr_2fr]">
      <div>
        <h3 className="text-xl font-semibold text-stone-900">ส่วนเสริม</h3>
        <p className="mt-1 text-stone-700">เลือกเพิ่มเฉพาะที่ร้านใช้{all.length > 0 && ` (มีใน ${all.join(" และ ")} แล้ว)`} ราคาต่อสาขา จ่ายรายปีประหยัด 2 เดือน แจ้งทีมงานเพื่อเปิดใช้</p>
        <LinkButton href="#contact" className="mt-4">สอบถามส่วนเสริม</LinkButton>
      </div>
      <AddonList />
    </div>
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
