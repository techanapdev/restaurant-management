"use client";
import { useState } from "react";
import { initials } from "@rm/platform/media";
import { cn } from "@/lib/cn";

const SIZES = { sm: "h-8 w-8 text-xs", md: "h-10 w-10 text-sm", lg: "h-24 w-24 text-2xl" } as const;

/** A person's photo, or their initials when there is none (or it fails to load). */
export function Avatar({ src, name, size = "md", className, decorative = false }: {
  src: string | null | undefined;
  name: string | null | undefined;
  size?: keyof typeof SIZES;
  className?: string;
  /** The name is already shown next to it: don't read it twice. */
  decorative?: boolean;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const show = src && failed !== src;
  return (
    <span className={cn("inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-amber-100 font-semibold text-amber-900", SIZES[size], className)}>
      {show ? (
        // eslint-disable-next-line @next/next/no-img-element -- already resized WebP or LINE's CDN; no optimizer needed
        <img src={src} alt="" referrerPolicy="no-referrer" loading="lazy" decoding="async"
          className="h-full w-full object-cover" onError={() => setFailed(src)} />
      ) : (
        <span aria-hidden>{initials(name)}</span>
      )}
      {!decorative && <span className="sr-only">{name ?? ""}</span>}
    </span>
  );
}
