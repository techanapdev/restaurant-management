import { num, thb } from "@/lib/format";
import type { TierCard } from "../schema";

/** The member's level, what is missing for the next one, and what every level gives. */
export function TierStatus({ tier: t }: { tier: TierCard }) {
  const goal = t.next ? t.spend + t.next.missing : 0;
  return (
    <section className="space-y-3 border-b border-stone-200 pb-5" aria-label="ระดับสมาชิก">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-lg font-semibold">{t.name ? `ระดับ ${t.name}` : "ยังไม่ถึงระดับแรก"}</p>
        <p className="text-sm text-stone-600">ยอด 12 เดือน {thb(t.spend)}</p>
      </div>
      {t.next && (
        <div className="space-y-1">
          <div role="progressbar" aria-label={`ความคืบหน้าสู่ระดับ ${t.next.name}`} aria-valuemin={0} aria-valuemax={goal} aria-valuenow={t.spend} className="h-2 overflow-hidden rounded-full bg-stone-200">
            <div className="h-full bg-[var(--brand-primary)]" style={{ width: `${(t.spend / goal) * 100}%` }} />
          </div>
          <p className="text-sm text-stone-600">อีก {thb(t.next.missing)} ถึงระดับ {t.next.name}</p>
        </div>
      )}
      <details className="text-sm">
        <summary className="flex min-h-11 cursor-pointer items-center underline underline-offset-2">สิทธิ์ของแต่ละระดับ</summary>
        <ul className="divide-y divide-stone-100">
          {t.levels.map((l) => (
            <li key={l.name} className="py-2.5" aria-current={l.name === t.name || undefined}>
              <p className="font-semibold">{l.name}{l.name === t.name && <span className="font-normal text-stone-600"> (ระดับของคุณ)</span>}</p>
              <p className="text-stone-600">
                {[l.minSpend > 0 ? `ยอด 12 เดือนครบ ${thb(l.minSpend)}` : "สมาชิกทุกคน", l.multiplier > 1 && `แต้มคูณ ${num(l.multiplier)}`, l.birthday && `คูปองวันเกิด ${l.birthday}`].filter(Boolean).join(" · ")}
              </p>
              {l.perks && <p className="whitespace-pre-line text-stone-600">{l.perks}</p>}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
