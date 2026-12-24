import type { Metadata } from "next";
import Link from "next/link";
import { LinkButton } from "@/components/ui";
import { SITE } from "@/lib/site";
import { SWITCH_DATA, SWITCH_STAGES } from "@/modules/landing/switch-content";
import { PrintButton } from "@/modules/landing/ui/print-button";

export const metadata: Metadata = {
  title: `เช็กลิสต์ย้ายจาก POS เดิม | ${SITE.name}`,
  description: "ย้ายจาก Wongnai POS หรือ POS อื่นทีละขั้น ตั้งแต่เก็บข้อมูลเดิมจนถึงสัปดาห์แรก พร้อมแบบฟอร์มเมนู Excel",
  alternates: { canonical: `${SITE.url}/switch` },
};

/** A checklist a shop can print and tick when it moves from another POS. */
export default function SwitchPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:py-16 print:max-w-none print:py-0">
      <Link href="/" className="text-sm font-medium text-stone-600 underline underline-offset-2 print:hidden">{SITE.name}</Link>
      <h1 className="mt-6 text-3xl font-semibold text-stone-900">เช็กลิสต์ย้ายจาก POS เดิม</h1>
      <p className="mt-2 text-stone-700">ใช้ได้กับ Wongnai POS และ POS อื่น ระบบเดิมส่งออกเมนูไม่ได้ก็ย้ายได้ กรอกเมนูในไฟล์เดียวแล้วส่งให้ทีมงาน</p>
      <div className="mt-5 flex flex-wrap gap-2 print:hidden">
        <a href="/menu-template.xlsx" download className="inline-flex h-11 items-center rounded-lg bg-brand-700 px-4 text-[0.95rem] font-medium text-white hover:bg-brand-800">ดาวน์โหลดแบบฟอร์มเมนู (Excel)</a>
        <PrintButton />
      </div>

      {SWITCH_STAGES.map((s, i) => (
        <section key={s.title} className="mt-10 print:mt-6 print:break-inside-avoid">
          <h2 className="text-xl font-semibold text-stone-900">{i + 1}. {s.title}</h2>
          <p className="text-sm text-stone-600">{s.when}</p>
          <ul className="mt-3 divide-y divide-stone-200 border-y border-stone-200">
            {s.steps.map((step) => (
              <li key={step.text}>
                <label className="flex min-h-11 cursor-pointer items-start gap-3 py-3">
                  <input type="checkbox" className="mt-1 size-5 shrink-0 accent-brand-700" />
                  <span className="text-stone-800">{step.text}<span className="block text-sm text-stone-500">{step.who}</span></span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section className="mt-10 print:break-inside-avoid">
        <h2 className="text-xl font-semibold text-stone-900">อะไรย้ายได้บ้าง</h2>
        <dl className="mt-3 divide-y divide-stone-200 border-y border-stone-200">
          {SWITCH_DATA.map((d) => (
            <div key={d.what} className="grid gap-x-6 py-3 sm:grid-cols-[14rem_1fr]">
              <dt className="font-medium text-stone-900">{d.what}</dt>
              <dd className="text-stone-700">{d.how}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-sm text-stone-600">อย่าส่งไฟล์ที่มีชื่อหรือเบอร์โทรลูกค้าทางแชต ให้ทีมงานที่ได้สิทธิ์เข้าร้านอัปโหลดในระบบ</p>
      </section>

      <div className="mt-10 flex flex-wrap gap-2 print:hidden">
        <LinkButton href="/#contact" variant="primary">ให้ทีมงานช่วยย้าย</LinkButton>
        <LinkButton href="/signup">สมัครทดลองใช้</LinkButton>
      </div>
    </main>
  );
}
