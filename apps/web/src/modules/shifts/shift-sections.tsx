import Link from "next/link";
import { cn } from "@/lib/cn";

/** Plan and cost are two pages under one menu entry. */
export function ShiftSections({ base, at }: { base: string; at: "plan" | "labour" }) {
  return (
    <nav aria-label="กะและค่าแรง" className="mb-6 flex border-b border-stone-200">
      {[{ key: "plan", href: base, label: "ตารางกะและเวลางาน" }, { key: "labour", href: `${base}/labour`, label: "ค่าแรง" }].map((l) => (
        <Link key={l.key} href={l.href} aria-current={l.key === at ? "page" : undefined}
          className={cn("flex h-11 items-center border-b-2 px-4 text-[0.95rem] font-medium", l.key === at ? "border-brand-700 text-stone-900" : "border-transparent text-stone-600 hover:text-stone-900")}>
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
