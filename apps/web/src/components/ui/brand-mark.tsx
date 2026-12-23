import { cn } from "@/lib/cn";

/** The product's mark: an order slip torn off the pad. Same drawing as public/icon.svg. */
export function BrandMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden className={cn("shrink-0", className)}>
      <rect width="32" height="32" rx="4" className="fill-brand-700" />
      <path d="M9 6h14v19l-2.33-2-2.34 2L16 23l-2.33 2-2.34-2L9 25z" fill="#fff" />
      <path d="M12 11h8M12 15h8M12 19h4" className="stroke-brand-700" strokeWidth="1.75" />
    </svg>
  );
}
