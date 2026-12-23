import Link from "next/link";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "themed";
type Size = "sm" | "md" | "lg";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-brand-700 text-white hover:bg-brand-800 active:bg-brand-900",
  secondary: "border border-stone-300 bg-white text-stone-800 hover:border-stone-400 hover:bg-stone-50 active:bg-stone-100",
  ghost: "text-stone-700 hover:bg-stone-100 active:bg-stone-200",
  danger: "bg-red-700 text-white hover:bg-red-800 active:bg-red-900",
  // The shop's own colour, on pages its customers see.
  themed: "bg-[var(--brand-primary)] text-[var(--brand-primary-fg)] hover:opacity-90 active:opacity-80",
};
const SIZES: Record<Size, string> = {
  sm: "h-8 px-3 text-sm pointer-coarse:h-11 pointer-coarse:px-3.5",
  md: "h-10 px-4 text-[0.95rem] pointer-coarse:h-12",
  lg: "h-12 px-5 text-lg",
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  /** Shows a spinner and blocks clicks while a request runs. */
  loading?: boolean;
}

const BASE = cn(
  "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium transition-[background-color,border-color,box-shadow,color] duration-100",
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600",
);

/** A link that looks like a button (navigation, e.g. "เปิด POS"). */
export function LinkButton({ variant = "secondary", size = "md", className, ...props }: React.ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return <Link className={cn(BASE, VARIANTS[variant], SIZES[size], className)} {...props} />;
}

export function Button({ variant = "primary", size = "md", loading = false, className, type = "button", disabled, children, ...props }: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        BASE,
        "disabled:pointer-events-none disabled:opacity-50",
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...props}
    >
      {loading && <Spinner />}
      {children}
    </button>
  );
}

function Spinner() {
  return (
    <svg viewBox="0 0 24 24" className="size-4 animate-spin" aria-hidden>
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
