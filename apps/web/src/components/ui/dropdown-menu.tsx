"use client";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { Icon, type IconName } from "./icon";

export type MenuItem =
  | { kind?: "action"; label: string; icon?: IconName; onSelect: () => void; tone?: "default" | "danger"; disabled?: boolean }
  | { kind: "link"; label: string; icon?: IconName; href: string }
  | { kind: "separator" }
  | { kind: "label"; label: string };

/**
 * A button that opens a list of actions or links (row actions, the account menu, branch
 * switcher). Keyboard: Enter/Space/↓ opens, ↑↓ moves, Esc closes and returns focus.
 */
export function DropdownMenu({ trigger, label, items, align = "end", className, triggerClassName }: {
  trigger: React.ReactNode;
  /** Accessible name of the trigger when it shows only an icon. */
  label?: string;
  items: ReadonlyArray<MenuItem>;
  align?: "start" | "end";
  className?: string;
  triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  const focusItem = (index: number) => {
    const all = root.current?.querySelectorAll<HTMLElement>("[role=menuitem]:not([aria-disabled=true])");
    if (!all?.length) return;
    all[(index + all.length) % all.length]?.focus();
  };

  const close = useCallback((refocus = true) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) close(false); };
    document.addEventListener("pointerdown", onPointer);
    requestAnimationFrame(() => focusItem(0));
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open, close]);

  const onMenuKey = (e: React.KeyboardEvent) => {
    const all = Array.from(root.current?.querySelectorAll<HTMLElement>("[role=menuitem]:not([aria-disabled=true])") ?? []);
    const at = all.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") { e.preventDefault(); focusItem(at + 1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); focusItem(at - 1); }
    else if (e.key === "Home") { e.preventDefault(); focusItem(0); }
    else if (e.key === "End") { e.preventDefault(); focusItem(-1); }
    else if (e.key === "Escape") { e.preventDefault(); close(); }
    else if (e.key === "Tab") close(false);
  };

  const itemClass = "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm outline-none pointer-coarse:py-3 focus:bg-stone-100 hover:bg-stone-100";

  return (
    <div ref={root} className={cn("relative inline-block", className)}>
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={label}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); } }}
        className={triggerClassName}
      >
        {trigger}
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          onKeyDown={onMenuKey}
          className={cn(
            "absolute z-50 mt-1.5 min-w-52 max-w-[min(20rem,calc(100vw-2rem))] origin-top animate-pop-in rounded-xl border border-stone-200 bg-white p-1.5 text-stone-800 shadow-pop",
            align === "end" ? "right-0" : "left-0",
          )}
        >
          {items.map((item, i) => {
            if (item.kind === "separator") return <div key={i} role="separator" className="my-1.5 h-px bg-stone-100" />;
            if (item.kind === "label") return <p key={i} className="truncate px-2.5 pb-1 pt-2 text-xs font-medium text-stone-400">{item.label}</p>;
            const icon = item.icon && <Icon name={item.icon} size={16} className="text-stone-400" />;
            if (item.kind === "link") {
              return (
                <Link key={i} href={item.href} role="menuitem" tabIndex={-1} className={itemClass} onClick={() => close(false)}>
                  {icon}<span className="truncate">{item.label}</span>
                </Link>
              );
            }
            return (
              <button
                key={i}
                type="button"
                role="menuitem"
                tabIndex={-1}
                aria-disabled={item.disabled || undefined}
                disabled={item.disabled}
                onClick={() => { close(); item.onSelect(); }}
                className={cn(itemClass, item.tone === "danger" && "text-red-700 focus:bg-red-50 hover:bg-red-50", item.disabled && "opacity-50")}
              >
                {icon}<span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
