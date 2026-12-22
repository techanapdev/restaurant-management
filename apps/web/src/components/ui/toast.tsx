"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { Icon, type IconName } from "./icon";

export type ToastTone = "success" | "error" | "info";

interface ToastItem {
  id: number;
  tone: ToastTone;
  title: string;
  description?: string;
}

export interface ToastApi {
  success: (title: string, description?: string) => void;
  error: (title: string, description?: string) => void;
  info: (title: string, description?: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const TONE: Record<ToastTone, { icon: IconName; className: string }> = {
  success: { icon: "check-circle", className: "text-emerald-600" },
  error: { icon: "alert", className: "text-red-600" },
  info: { icon: "info", className: "text-stone-500" },
};
const DURATION: Record<ToastTone, number> = { success: 3500, info: 4500, error: 7000 };
const MAX_VISIBLE = 3;

/** Toasts for transient results ("saved", "sent to kitchen"). Form errors stay inline. */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setItems((all) => all.filter((t) => t.id !== id)), []);
  const push = useCallback((tone: ToastTone, title: string, description?: string) => {
    const id = nextId.current++;
    setItems((all) => [...all.filter((t) => t.title !== title), { id, tone, title, description }].slice(-MAX_VISIBLE));
  }, []);

  const api = useMemo<ToastApi>(() => ({
    success: (t, d) => push("success", t, d),
    error: (t, d) => push("error", t, d),
    info: (t, d) => push("info", t, d),
  }), [push]);

  return (
    <ToastContext value={api}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 p-4 sm:items-end sm:p-6"
        style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
      >
        {items.map((t) => <ToastCard key={t.id} item={t} onDismiss={dismiss} />)}
      </div>
    </ToastContext>
  );
}

function ToastCard({ item, onDismiss }: { item: ToastItem; onDismiss: (id: number) => void }) {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return;
    const t = setTimeout(() => onDismiss(item.id), DURATION[item.tone]);
    return () => clearTimeout(t);
  }, [paused, item.id, item.tone, onDismiss]);
  const tone = TONE[item.tone];
  return (
    <div
      role={item.tone === "error" ? "alert" : "status"}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      className="pointer-events-auto flex w-full max-w-sm animate-toast-in items-start gap-3 rounded-xl border border-stone-200 bg-white p-3.5 pr-2 text-sm shadow-pop"
    >
      <Icon name={tone.icon} size={20} className={cn("mt-px", tone.className)} />
      <div className="min-w-0 flex-1">
        <p className="font-medium text-stone-900">{item.title}</p>
        {item.description && <p className="mt-0.5 text-stone-600">{item.description}</p>}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(item.id)}
        aria-label="ปิดข้อความ"
        className="-my-1 grid size-8 place-items-center rounded-md text-stone-400 hover:bg-stone-100 hover:text-stone-700 pointer-coarse:size-10"
      >
        <Icon name="x" size={16} />
      </button>
    </div>
  );
}

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error("useToast needs <ToastProvider> (it is in the root layout)");
  return api;
}
