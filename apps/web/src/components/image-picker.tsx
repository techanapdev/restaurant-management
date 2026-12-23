"use client";
import { useId, useRef, useState } from "react";
import { ACCEPTED_IMAGE_TYPES } from "@rm/platform/media";
import { Button, useConfirm } from "@/components/ui";
import { cn } from "@/lib/cn";

export interface ImagePickerProps {
  /** Current photo, if any. */
  imageUrl: string | null;
  label: string;
  shape?: "square" | "circle" | "wide";
  /** Resize, upload and attach; throw to show an error. */
  onPick: (file: File) => Promise<void>;
  onRemove?: () => Promise<void>;
  /** Shown in place of a photo (e.g. initials). */
  placeholder?: React.ReactNode;
}

/** Photo with "change" / "remove": the upload itself is the caller's. */
export function ImagePicker({ imageUrl, label, shape = "square", onPick, onRemove, placeholder }: ImagePickerProps) {
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const [busy, setBusy] = useState(false);
  const confirm = useConfirm();
  const [error, setError] = useState<string | null>(null);

  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "ทำรายการไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className={cn("relative h-20 shrink-0 overflow-hidden bg-stone-100 ring-1 ring-stone-200", shape === "wide" ? "w-44" : "w-20", shape === "circle" ? "rounded-full" : "rounded-xl")}>
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- already resized WebP in Storage
          <img src={imageUrl} alt={label} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-xs text-stone-400">{placeholder ?? "ไม่มีรูป"}</div>
        )}
        {busy && <div className="absolute inset-0 flex items-center justify-center bg-white/70 text-xs">กำลังอัปโหลด…</div>}
      </div>
      <div className="space-y-1">
        <input
          ref={input}
          id={id}
          type="file"
          accept={ACCEPTED_IMAGE_TYPES.join(",")}
          className="sr-only"
          aria-label={`เลือกรูป ${label}`}
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = ""; // picking the same file again still fires
            if (file) void act(() => onPick(file));
          }}
        />
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => input.current?.click()}>
            {imageUrl ? "เปลี่ยนรูป" : "เพิ่มรูป"}
          </Button>
          {imageUrl && onRemove && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={async () => {
              if (await confirm({ title: "ลบรูปนี้?", description: label, confirmLabel: "ลบรูป", tone: "danger" })) void act(onRemove);
            }}>ลบรูป</Button>
          )}
        </div>
        {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      </div>
    </div>
  );
}
