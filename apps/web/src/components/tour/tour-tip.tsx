"use client";
import { useEffect, useId, useRef, useState } from "react";
import { SCREEN_NAMES, type Guide, type GuideScreen } from "@rm/platform/guides";
import { Button } from "@/components/ui";

const GAP = 12;
const EDGE = 12;
const PAD = 6;

const tipWidth = () => Math.min(340, window.innerWidth - EDGE * 2);

interface Box { top: number; left: number; width: number; height: number }

/** Finds the step's element on the page, following it as the page scrolls, resizes or shows it later (a panel that opens). */
function useAnchor(anchor: string | undefined): Box | null {
  const [box, setBox] = useState<Box | null>(null);
  useEffect(() => {
    let last = "";
    let scrolled = false;
    const measure = () => {
      const el = anchor ? document.querySelector<HTMLElement>(`[data-tour="${CSS.escape(anchor)}"]`) : null;
      const r = el?.getBoundingClientRect();
      const next = r && r.width > 0 && r.height > 0 ? { top: r.top, left: r.left, width: r.width, height: r.height } : null;
      const key = next ? `${Math.round(next.top)},${Math.round(next.left)},${Math.round(next.width)},${Math.round(next.height)}` : "";
      if (key === last) return;
      last = key;
      setBox(next);
      if (el && next && !scrolled) {
        scrolled = true;
        el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
      }
    };
    const first = requestAnimationFrame(measure);
    // Polling as well as events: a panel or button can appear after staff tap something.
    const timer = window.setInterval(measure, 250);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      cancelAnimationFrame(first);
      window.clearInterval(timer);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [anchor]);
  return box;
}

/** Where the tip goes: below or above a small target, beside a tall one, along the bottom edge when nothing fits. */
function placeTip(box: Box | null, width: number): React.CSSProperties {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (!box) return { left: (vw - width) / 2, top: "50%", transform: "translateY(-50%)" };
  const centred = Math.min(Math.max(box.left + box.width / 2 - width / 2, EDGE), vw - width - EDGE);
  const below = vh - (box.top + box.height);
  if (box.height < vh * 0.5 && below >= 220) return { left: centred, top: box.top + box.height + GAP };
  if (box.height < vh * 0.5 && box.top >= 220) return { left: centred, bottom: vh - box.top + GAP };
  const top = Math.min(Math.max(box.top, EDGE), vh - 260);
  if (box.left >= width + GAP + EDGE) return { left: box.left - width - GAP, top };
  if (vw - (box.left + box.width) >= width + GAP + EDGE) return { left: box.left + box.width + GAP, top };
  return { left: centred, bottom: EDGE };
}

/**
 * One tip of a guide: a ring around the element it is about and a small card beside it. Nothing is blocked:
 * staff can tap the highlighted control (or anything else) while the tip is up.
 */
export function TourTip({ guide, step, screen, onNext, onBack, onClose }: {
  guide: Guide;
  step: number;
  screen: GuideScreen;
  onNext: () => void;
  onBack?: () => void;
  onClose: () => void;
}) {
  const current = guide.steps[step]!;
  const box = useAnchor(current.anchor);
  const card = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const bodyId = useId();
  // Only ever rendered in the browser (the running tour is read from sessionStorage), so window is there.
  const [width, setWidth] = useState(() => tipWidth());
  const last = step === guide.steps.length - 1;
  const next = guide.steps[step + 1];
  const elsewhere = next && next.screen !== screen ? next.screen : undefined;

  useEffect(() => {
    const fit = () => setWidth(tipWidth());
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  // Each new tip takes focus so a keyboard or screen reader follows it; Esc closes the tour.
  useEffect(() => { card.current?.focus({ preventScroll: true }); }, [step]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="pointer-events-none fixed inset-0 z-[55]">
      {box && (
        <div aria-hidden className="absolute rounded-lg ring-2 ring-brand-600 transition-all duration-150"
          style={{ top: box.top - PAD, left: box.left - PAD, width: box.width + PAD * 2, height: box.height + PAD * 2,
            boxShadow: "0 0 0 9999px rgb(22 26 24 / 0.35)" }} />
      )}
      <div ref={card} role="dialog" aria-modal="false" aria-labelledby={titleId} aria-describedby={bodyId} tabIndex={-1}
        className="pointer-events-auto absolute animate-pop-in rounded-xl border border-stone-200 bg-white p-4 text-stone-900 shadow-modal outline-none"
        style={{ width, ...placeTip(box, width) }}>
        <p className="text-xs text-stone-600">{guide.title} · {step + 1}/{guide.steps.length}</p>
        <h2 id={titleId} className="mt-1 font-semibold">{current.title}</h2>
        <p id={bodyId} className="mt-1 text-sm text-stone-700">{current.body}</p>
        {elsewhere && (
          <p className="mt-2 text-sm text-stone-600">ทำขั้นนี้แล้ว ทิปจะไปต่อที่{SCREEN_NAMES[elsewhere]}</p>
        )}
        <div className="mt-4 flex items-center justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={onClose}>{last ? "ปิด" : "ข้าม"}</Button>
          <div className="flex gap-2">
            {onBack && <Button variant="secondary" size="sm" onClick={onBack}>ย้อนกลับ</Button>}
            <Button size="sm" onClick={onNext}>{last ? "เสร็จแล้ว" : elsewhere ? "เข้าใจแล้ว" : "ถัดไป"}</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
