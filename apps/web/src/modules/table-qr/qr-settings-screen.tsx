"use client";
import { ErrorNotice, Skeleton } from "@/components/ui";
import { useBranchQr } from "./hooks/use-branch-qr";
import type { BranchQr } from "./schema";
import { QrSettingsForm } from "./ui/qr-settings-form";
import { StickerSheet } from "./ui/sticker-sheet";

/** Branch settings for ordering by QR, and printing the tables' stickers. */
export function QrSettingsScreen({ branchId, printersHref, floorHref, initial }: {
  branchId: string;
  printersHref: string;
  floorHref: string;
  initial: BranchQr | null;
}) {
  const { data, loadError, busy, reload, save } = useBranchQr(branchId, initial);
  if (!data) return busy ? <QrSettingsSkeleton /> : <ErrorNotice message={loadError ?? "โหลดไม่สำเร็จ"} onRetry={reload} />;
  return (
    <div className="max-w-3xl space-y-4">
      {/* Start again from the saved values after each save. */}
      <QrSettingsForm key={JSON.stringify(data.settings)} initial={data.settings} canPrint={data.canPrint} printersHref={printersHref} saving={busy} onSave={(b) => void save(b)} />
      <StickerSheet tables={data.tables} menuOnly={!data.settings.enabled || data.settings.mode === "session"} floorHref={floorHref} />
    </div>
  );
}

export function QrSettingsSkeleton() {
  return (
    <div className="max-w-3xl space-y-4">
      <Skeleton className="h-24" />
      <Skeleton className="h-72" />
      <Skeleton className="h-48" />
    </div>
  );
}
