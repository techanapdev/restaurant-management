import Link from "next/link";
import { ErrorNotice, Icon, Skeleton } from "@/components/ui";

/** The narrow centred card the sign-up pages share. */
export function SignupShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <main className="min-h-dvh px-4 py-10 sm:py-14">
      <div className="mx-auto w-full max-w-lg">
        <Link href="/" className="mb-8 flex items-center justify-center gap-2.5 text-stone-900">
          <span className="grid size-9 place-items-center rounded-lg bg-stone-900 text-white">
            <Icon name="utensils" size={18} />
          </span>
          <span className="font-semibold">Restaurant</span>
        </Link>
        <div className="mb-6 text-center">
          <h1 className="text-2xl font-semibold tracking-tight text-stone-900">{title}</h1>
          <p className="mt-1.5 text-sm text-stone-600">{subtitle}</p>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-card sm:p-8">{children}</div>
      </div>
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
