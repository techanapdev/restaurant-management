"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Icon, type IconName } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { SearchEntry, SearchKind } from "../schema";

const KINDS: Record<SearchKind, { label: string; icon: IconName }> = {
  action: { label: "หน้าจอทำงาน", icon: "receipt" },
  page: { label: "หน้าในระบบ", icon: "chevron-right" },
  shop: { label: "ร้านและสาขา", icon: "store" },
  dish: { label: "เมนูอาหาร", icon: "utensils" },
};
const SCREEN_ICONS: Record<string, IconName> = { pos: "receipt", floor: "grid", kitchen: "utensils" };
const iconOf = (e: SearchEntry): IconName =>
  e.kind === "action" ? (SCREEN_ICONS[e.href.split(/[/?]/).pop() ?? ""] ?? "plus") : KINDS[e.kind].icon;

export interface CommandPaletteProps {
  open: boolean;
  query: string;
  onQuery: (q: string) => void;
  results: SearchEntry[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  /** What to show for the shortcut, e.g. "⌘K"; null while unknown. */
  shortcutLabel: string | null;
  onPick: (entry: SearchEntry) => void;
  onClose: () => void;
}

/** The search box: type part of a page, screen or dish name, move with ↑ ↓ and open with Enter. */
export function CommandPalette({ open, query, onQuery, results, loading, error, onRetry, shortcutLabel, onPick, onClose }: CommandPaletteProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [active, setActive] = useState(0);
  // A new list starts at its first row.
  const [shown, setShown] = useState(results);
  if (shown !== results) {
    setShown(results);
    setActive(0);
  }

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
      inputRef.current?.select();
    }
    if (!open && el.open) el.close();
  }, [open]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  // Group by kind, keeping the ranked order inside each group and the groups in order of their best row.
  const groups: Array<{ kind: SearchKind; rows: Array<{ entry: SearchEntry; index: number }> }> = [];
  results.forEach((entry, index) => {
    const g = groups.find((x) => x.kind === entry.kind) ?? groups[groups.push({ kind: entry.kind, rows: [] }) - 1]!;
    g.rows.push({ entry, index });
  });
  // Rows are numbered in the order they appear on screen.
  const ordered = groups.flatMap((g) => g.rows.map((r) => r.entry));
  const position = new Map(ordered.map((e, i) => [e.id, i]));
  const optionId = (i: number) => `${listId}-${i}`;
  const current = ordered[active];

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return; // Thai and other input methods use Enter to pick a word
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(i + 1, ordered.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Enter") {
      if (current) { e.preventDefault(); onPick(current); }
    }
  };


  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-label="ค้นหา"
      className="m-auto mt-[min(12vh,6rem)] w-[min(40rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-stone-200 bg-white p-0 text-stone-900 shadow-modal max-sm:mt-3"
    >
      <div className="flex max-h-[min(36rem,calc(100dvh-6rem))] flex-col">
        <div className="flex items-center gap-3 border-b border-stone-200 px-4">
          <Icon name="search" size={18} className="text-stone-400" />
          <input
            ref={inputRef}
            role="combobox"
            aria-expanded
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={current ? optionId(active) : undefined}
            aria-label="ค้นหาหน้า หน้าจอ หรือเมนูอาหาร"
            placeholder="ค้นหาหน้า หน้าจอ หรือเมนู เช่น ปิดรอบ, เปิดโต๊ะ, กะเพรา"
            value={query}
            maxLength={80}
            onChange={(e) => onQuery(e.target.value)}
            onKeyDown={onKeyDown}
            className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-stone-400"
          />
          <kbd className="hidden rounded border border-stone-200 px-1.5 py-0.5 text-xs text-stone-500 sm:block">Esc</kbd>
        </div>

        <div className="min-h-0 overflow-y-auto p-2">
          {error ? (
            <div role="alert" className="flex items-center justify-between gap-3 px-3 py-6 text-sm text-stone-600">
              <span>โหลดรายการของร้านไม่สำเร็จ: {error}</span>
              <button type="button" onClick={onRetry} className="rounded-lg px-3 py-1.5 font-medium text-brand-700 hover:bg-brand-50">ลองอีกครั้ง</button>
            </div>
          ) : results.length === 0 ? (
            <p role="status" className="px-3 py-8 text-center text-sm text-stone-500">
              {loading ? "กำลังโหลด…" : query.trim() ? `ไม่พบ “${query.trim()}” ลองใช้คำอื่น` : "พิมพ์ชื่อหน้า หน้าจอ หรือเมนูที่ต้องการ"}
            </p>
          ) : (
            <ul ref={listRef} id={listId} role="listbox" aria-label="ผลการค้นหา">
              {groups.map((g) => (
                <li key={g.kind} role="presentation">
                  <p aria-hidden className="px-3 pb-1 pt-2 text-xs font-medium text-stone-500">{KINDS[g.kind].label}</p>
                  <ul role="presentation">
                    {g.rows.map(({ entry }) => {
                      const i = position.get(entry.id)!;
                      const on = i === active;
                      return (
                        <li
                          key={entry.id}
                          id={optionId(i)}
                          data-index={i}
                          role="option"
                          aria-selected={on}
                          onMouseMove={() => !on && setActive(i)}
                          onClick={() => onPick(entry)}
                          className={cn(
                            "flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 pointer-coarse:py-3.5",
                            on ? "bg-brand-50 text-brand-900" : "text-stone-800",
                          )}
                        >
                          <span className={cn("grid size-8 shrink-0 place-items-center rounded-md", on ? "bg-white text-brand-700" : "bg-stone-100 text-stone-500")}>
                            <Icon name={iconOf(entry)} size={16} />
                          </span>
                          <span className="min-w-0 flex-1 truncate font-medium">{entry.title}</span>
                          {entry.context && <span className="max-w-[45%] shrink-0 truncate text-sm text-stone-500">{entry.context}</span>}
                        </li>
                      );
                    })}
                  </ul>
                </li>
              ))}
            </ul>
          )}
          {loading && results.length > 0 && <p role="status" className="px-3 py-2 text-xs text-stone-400">กำลังโหลดรายการของร้าน…</p>}
        </div>

        <div className="hidden items-center gap-4 border-t border-stone-100 bg-stone-50/70 px-4 py-2 text-xs text-stone-500 pointer-fine:flex">
          <span><kbd className="font-sans">↑ ↓</kbd> เลือก</span>
          <span><kbd className="font-sans">Enter</kbd> เปิด</span>
          {shortcutLabel && <span className="ml-auto">กด <kbd className="font-sans font-medium text-stone-700">{shortcutLabel}</kbd> เพื่อเปิดการค้นหาจากทุกหน้า</span>}
        </div>
      </div>
    </dialog>
  );
}
