import { cn } from "@/lib/cn";
import type { PickupDisplay } from "../schema";

/** Ready numbers large, numbers being made beside them (below on a tall screen). */
export function DisplayBoard({ called, preparing, fresh }: Pick<PickupDisplay, "called" | "preparing"> & { fresh: ReadonlySet<string> }) {
  const [latest, ...earlier] = called;
  return (
    <main className="grid flex-1 landscape:grid-cols-[2fr_1fr] portrait:grid-rows-[2fr_1fr]">
      <section aria-labelledby="ready" className="flex min-w-0 flex-col bg-brand-900 p-6 lg:p-10">
        <h1 id="ready" className="text-3xl font-semibold lg:text-5xl">เชิญรับอาหาร</h1>
        <div aria-live="polite" className="flex flex-1 flex-col justify-center gap-6">
          {latest ? (
            <p className={cn("w-fit rounded-xl px-6 text-[clamp(6rem,36vmin,30rem)] font-bold leading-none tabular-nums", fresh.has(latest.call) && "bg-amber-200 text-stone-900")}>
              {latest.number}
            </p>
          ) : <p className="text-2xl text-brand-100">ยังไม่มีอาหารพร้อมรับ</p>}
          {earlier.length > 0 && (
            <ul className="flex flex-wrap gap-x-10 gap-y-3 text-[clamp(2.5rem,9vmin,7rem)] font-semibold leading-tight tabular-nums">
              {earlier.map((c) => <li key={c.number} className={cn("rounded-lg px-3", fresh.has(c.call) && "bg-amber-200 text-stone-900")}>{c.number}</li>)}
            </ul>
          )}
        </div>
      </section>
      <section aria-labelledby="making" className="min-w-0 p-6 lg:p-10">
        <h2 id="making" className="text-2xl font-semibold text-stone-300 lg:text-4xl">กำลังทำ</h2>
        <ul className="mt-6 flex flex-wrap gap-x-8 gap-y-3 text-[clamp(1.75rem,6vmin,4.5rem)] leading-tight tabular-nums text-stone-200">
          {preparing.map((n) => <li key={n}>{n}</li>)}
        </ul>
      </section>
    </main>
  );
}
