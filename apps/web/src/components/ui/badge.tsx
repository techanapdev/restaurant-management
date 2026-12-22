import { cn } from "@/lib/cn";

type Tone = "neutral" | "success" | "warn" | "danger" | "info" | "brand";
const TONES: Record<Tone, string> = {
  neutral: "bg-stone-100 text-stone-700 ring-stone-200",
  success: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  warn: "bg-amber-50 text-amber-800 ring-amber-200",
  danger: "bg-red-50 text-red-800 ring-red-200",
  info: "bg-sky-50 text-sky-800 ring-sky-200",
  brand: "bg-brand-50 text-brand-800 ring-brand-200",
};
const DOTS: Record<Tone, string> = {
  neutral: "bg-stone-400", success: "bg-emerald-500", warn: "bg-amber-500", danger: "bg-red-500", info: "bg-sky-500", brand: "bg-brand-500",
};

export function Badge({ tone = "neutral", dot = false, className, children, ...props }: React.HTMLAttributes<HTMLSpanElement> & {
  tone?: Tone;
  /** A status dot before the text. */
  dot?: boolean;
}) {
  return (
    <span
      className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", TONES[tone], className)}
      {...props}
    >
      {dot && <span aria-hidden className={cn("size-1.5 rounded-full", DOTS[tone])} />}
      {children}
    </span>
  );
}
