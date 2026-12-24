"use client";
import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui";

const noSubscribe = () => () => {};

/** A link to send by hand (LINE, email) with a copy button. */
export function CopyLink({ path }: { path: string }) {
  const [copied, setCopied] = useState(false);
  // The server does not know the address: it renders the path, then the browser fills it in.
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => null);
  const url = origin ? new URL(path, origin).toString() : path;
  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-2">
      <code className="max-w-56 truncate rounded bg-stone-100 px-2 py-1 text-xs">{url}</code>
      <Button size="sm" variant="secondary" onClick={async () => {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}>{copied ? "คัดลอกแล้ว" : "คัดลอกลิงก์"}</Button>
    </span>
  );
}
