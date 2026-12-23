"use client";
import { useState } from "react";
import { Button } from "@/components/ui";

/** A link to send by hand (LINE, email) with a copy button. */
export function CopyLink({ path }: { path: string }) {
  const [copied, setCopied] = useState(false);
  const url = typeof window === "undefined" ? path : new URL(path, window.location.origin).toString();
  return (
    <span className="inline-flex items-center gap-2">
      <code className="max-w-56 truncate rounded bg-stone-100 px-2 py-1 text-xs">{url}</code>
      <Button size="sm" variant="secondary" onClick={async () => {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}>{copied ? "คัดลอกแล้ว" : "คัดลอกลิงก์"}</Button>
    </span>
  );
}
