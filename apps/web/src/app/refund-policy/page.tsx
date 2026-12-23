import type { Metadata } from "next";
import Link from "next/link";
import { SITE } from "@/lib/site";
import { REFUND_DETAILS, REFUND_POLICY } from "@/modules/subscription/lib/refund-policy";

export const metadata: Metadata = {
  title: `นโยบายการยกเลิกและคืนเงิน | ${SITE.name}`,
  description: "การยกเลิกแพ็กเกจและการขอคืนค่าบริการ",
  alternates: { canonical: `${SITE.url}/refund-policy` },
};

export default function RefundPolicyPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-12 sm:py-16">
      <Link href="/" className="text-sm font-medium text-stone-600 underline underline-offset-2">{SITE.name}</Link>
      <h1 className="mt-6 text-3xl font-semibold tracking-tight">นโยบายการยกเลิกและคืนเงิน</h1>
      <p className="mt-2 text-stone-600">ใช้กับค่าแพ็กเกจรายเดือนที่ชำระผ่านระบบ</p>
      <ul className="mt-6 list-disc space-y-2 pl-5">{REFUND_POLICY.map((l) => <li key={l}>{l}</li>)}</ul>
      {REFUND_DETAILS.map((d) => (
        <section key={d.title} className="mt-8">
          <h2 className="text-lg font-semibold">{d.title}</h2>
          <p className="mt-1.5 text-stone-700">{d.body}</p>
        </section>
      ))}
    </main>
  );
}
