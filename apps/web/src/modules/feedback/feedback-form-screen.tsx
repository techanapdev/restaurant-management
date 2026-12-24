"use client";
import { useMemo, useState } from "react";
import { resolveTheme, themeToCssVars } from "@rm/platform/tenancy";
import { ShopBanner } from "@/components/shop-banner";
import { Button, ErrorNotice, Skeleton } from "@/components/ui";
import { useLiveQuery } from "@/hooks/use-live-query";
import { cn } from "@/lib/cn";
import { shopDay, weekdayDate } from "@/lib/format";
import * as feedbackApi from "./api-client";
import { SCORE_LABELS } from "./constants";

/** A customer rates the meal on their receipt: one tap, and a few words if they like. */
export function FeedbackFormScreen({ token }: { token: string }) {
  const { data: page, error, reload } = useLiveQuery(`feedback:${token}`, (signal) => feedbackApi.fetchFeedbackPage(token, signal), null);
  const [score, setScore] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const style = useMemo(() => (page ? themeToCssVars(resolveTheme(page.shop.theme, page.branch.theme)) as React.CSSProperties : undefined), [page]);

  if (!page) {
    return <main className="mx-auto max-w-md px-4 py-8">{error ? <ErrorNotice message={error} onRetry={reload} /> : <Skeleton className="h-80" />}</main>;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (score === null) return;
    setSending(true);
    setFailure(null);
    try {
      await feedbackApi.sendAnswer(token, { score, comment: comment.trim() || undefined });
      setSent(true);
    } catch (err) {
      setFailure(err instanceof Error ? err.message : "ส่งไม่สำเร็จ ลองอีกครั้ง");
      reload();
    } finally {
      setSending(false);
    }
  }

  const done = sent || page.state === "done";
  return (
    <div style={style} className="min-h-dvh bg-[var(--brand-bg)] pb-10 font-[family-name:var(--brand-font)] text-[var(--brand-fg)]">
      <div className="mx-auto max-w-md">
        <ShopBanner name={page.shop.name} note={`${page.branch.name} · ${weekdayDate(shopDay(page.at))}`} logoUrl={page.shop.logoUrl} coverUrl={page.shop.coverUrl} />
        <main className="px-4 pt-6">
          {done || page.state === "closed" ? (
            <div role="status">
              <h2 className="text-lg font-semibold">{done ? "ขอบคุณสำหรับคะแนน" : "ให้คะแนนบิลนี้ไม่ได้แล้ว"}</h2>
              <p className="mt-1 opacity-80">{done ? "ร้านได้รับแล้ว" : "ให้คะแนนได้ภายใน 7 วันหลังมื้ออาหาร ถ้ามีเรื่องอยากบอก ติดต่อร้านได้โดยตรง"}</p>
            </div>
          ) : (
            <form className="space-y-6" onSubmit={(e) => void submit(e)}>
              <fieldset>
                <legend className="text-lg font-semibold">มื้อนี้เป็นอย่างไรบ้าง</legend>
                <div className="mt-3 grid grid-cols-5 gap-2">
                  {SCORE_LABELS.map((label, i) => (
                    <label key={label} className={cn("flex min-h-18 cursor-pointer flex-col items-center justify-center rounded-[var(--brand-radius)] border has-focus-visible:outline-2 has-focus-visible:outline-offset-2",
                      score === i + 1 ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-[var(--brand-primary-fg)]" : "border-stone-300 bg-white text-stone-900")}>
                      <input type="radio" name="score" className="sr-only" checked={score === i + 1} onChange={() => setScore(i + 1)} />
                      <span aria-hidden className="text-xl font-semibold tabular-nums">{i + 1}</span>
                      <span className="text-xs">{label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="block">
                <span className="mb-1.5 block font-medium">{score !== null && score <= 2 ? "เกิดอะไรขึ้นบ้าง (ไม่บังคับ)" : "อยากบอกอะไรร้าน (ไม่บังคับ)"}</span>
                <textarea rows={4} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)}
                  className="block w-full rounded-[var(--brand-radius)] border border-stone-300 bg-white px-3 py-2.5 text-stone-900" />
              </label>
              {failure && <ErrorNotice message={failure} />}
              <Button type="submit" size="lg" loading={sending} disabled={score === null} className="w-full !bg-[var(--brand-primary)] !text-[var(--brand-primary-fg)]">ส่งคะแนน</Button>
              <p className="text-sm opacity-80">ร้านเห็นคะแนน ข้อความ และรู้ว่ามาจากบิลไหน ไม่ต้องใส่ชื่อหรือเบอร์โทร ข้อความจะถูกลบหลังครบ 1 ปี</p>
            </form>
          )}
        </main>
      </div>
    </div>
  );
}
