import Link from "next/link";
import { BrandMark, ErrorNotice, Skeleton } from "@/components/ui";
import { SITE } from "@/lib/site";

/** The narrow page the sign-up screens share. */
export function SignupShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-lg px-4 py-10 sm:py-14">
      <Link href="/" className="mb-8 inline-flex items-center gap-2.5 font-semibold text-stone-900"><BrandMark size={30} />{SITE.shortName}</Link>
      <h1 className="text-2xl font-semibold text-stone-900">{title}</h1>
      <p className="mb-8 mt-1 text-stone-700">{subtitle}</p>
      {children}
    </main>
  );
}

export function FormSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true">
      {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-16" />)}
      <Skeleton className="h-12" />
    </div>
  );
}

export function Unavailable() {
  return (
    <div className="space-y-4">
      <ErrorNotice message="ตอนนี้เปิดหน้าสมัครไม่ได้ ลองรีเฟรชอีกครั้งในอีกสักครู่" />
      <p className="text-center text-sm text-stone-600">
        หรือ <Link href="/#contact" className="font-medium text-brand-800 underline-offset-2 hover:underline">ฝากข้อมูลให้ทีมงานติดต่อกลับ</Link>
      </p>
    </div>
  );
}
