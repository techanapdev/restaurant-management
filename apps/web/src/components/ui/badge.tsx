import { cn } from "@/lib/cn";

type Tone = "neutral" | "success" | "warn" | "danger" | "info" | "brand";
const TONES: Record<Tone, string> = {
  neutral: "bg-stone-100 text-stone-700",
  success: "bg-emerald-100 text-emerald-800",
  warn: "bg-amber-100 text-amber-800",
  danger: "bg-red-100 text-red-800",
  info: "bg-sky-100 text-sky-800",
  brand: "bg-brand-100 text-brand-800",
};
const DOTS: Record<Tone, string> = {
  neutral: "bg-stone-400", success: "bg-emerald-500", warn: "bg-amber-500", danger: "bg-red-500", info: "bg-sky-500", brand: "bg-brand-500",
};

export function Badge({ tone = "neutral", dot = false, className, children, ...props }: React.HTMLAttributes<HTMLSpanElement> & {
  tone?: Tone;
  /** A live state: a coloured dot and plain text, no tag. */
  dot?: boolean;
}) {
  return (
    <span
      className={cn("inline-flex items-center gap-1.5 whitespace-nowrap", dot ? "text-sm" : cn("rounded-md px-1.5 py-0.5 text-xs font-medium", TONES[tone]), className)}
      {...props}
    >
      {dot && <span aria-hidden className={cn("size-2 rounded-full", DOTS[tone])} />}
      {children}
    </span>
  );
}
