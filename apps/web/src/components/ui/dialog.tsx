"use client";
import { useEffect, useId, useRef } from "react";
import { cn } from "@/lib/cn";
import { Icon } from "./icon";

const SIZES = { sm: "w-[min(24rem,calc(100vw-2rem))]", md: "w-[min(32rem,calc(100vw-2rem))]", lg: "w-[min(44rem,calc(100vw-2rem))]" };

export interface DialogProps {
  open: boolean;
  title: string;
  /** One line under the title: what this dialog is for. */
  description?: React.ReactNode;
  onClose: () => void;
  children?: React.ReactNode;
  /** Action buttons, right-aligned in a footer bar (primary last). */
  footer?: React.ReactNode;
  size?: keyof typeof SIZES;
  /** On phones, slide up from the bottom edge (carts, pickers); a centred modal elsewhere. */
  sheet?: boolean;
  className?: string;
}

/** Modal built on the native <dialog>: focus trapping, Esc and backdrop come for free. */
export function Dialog({ open, title, description, onClose, children, footer, size = "md", sheet = false, className }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      className={cn(
        "m-auto max-h-[calc(100dvh-2rem)] overflow-hidden rounded-2xl border border-stone-200 bg-white p-0 text-stone-900 shadow-modal",
        SIZES[size],
        sheet && "max-sm:mb-0 max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0 max-sm:pb-[env(safe-area-inset-bottom)]",
        className,
      )}
    >
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
        <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-5">
          <div className="min-w-0">
            <h2 id={titleId} className="text-lg font-semibold leading-snug">{title}</h2>
            {description && <p id={descId} className="mt-1 text-sm text-stone-500">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิด"
            className="-mr-1.5 -mt-1 grid size-9 shrink-0 place-items-center rounded-lg text-stone-400 hover:bg-stone-100 hover:text-stone-700 pointer-coarse:size-11"
          >
            <Icon name="x" size={18} />
          </button>
        </div>
        {children && <div className="min-h-0 overflow-y-auto px-5 pb-5">{children}</div>}
        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-stone-100 bg-stone-50/70 px-5 py-3">
            {footer}
          </div>
        )}
      </div>
    </dialog>
  );
}
