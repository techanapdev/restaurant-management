"use client";
import { useState } from "react";
import { Button, Icon } from "@/components/ui";

/** Copies the full invitation link (no email is sent; the manager sends it by LINE or email). */
export function CopyButton({ path, label = "คัดลอกลิงก์เชิญ" }: { path: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <Button
      size="sm"
      variant="secondary"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(new URL(path, window.location.origin).toString());
          setCopied(true);
          setFailed(false);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          setFailed(true);
        }
      }}
    >
      <Icon name={copied ? "check" : "copy"} size={16} />
      {copied ? "คัดลอกแล้ว" : failed ? "คัดลอกไม่ได้ ลองกดค้างที่ลิงก์" : label}
    </Button>
  );
}

/** The link itself, selectable, for when copying is blocked. */
export function LinkText({ path }: { path: string }) {
  const url = typeof window === "undefined" ? path : new URL(path, window.location.origin).toString();
  return <code className="block select-all break-all rounded-lg bg-stone-100 px-3 py-2 text-xs text-stone-700">{url}</code>;
}
