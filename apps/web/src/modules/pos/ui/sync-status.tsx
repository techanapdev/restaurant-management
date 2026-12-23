import { Badge, Button } from "@/components/ui";

export interface SyncStatusProps {
  online: boolean;
  pending: number;
  rejected: number;
  syncing: boolean;
  needsLogin: boolean;
  /** Opens the refused orders. */
  onReview: () => void;
  menuSource: "loading" | "live" | "cache" | "unavailable";
}

/** One glance: is the POS connected, and is anything waiting to upload? */
export function SyncStatus({ online, pending, rejected, syncing, needsLogin, onReview, menuSource }: SyncStatusProps) {
  return (
    <div className="flex flex-wrap items-center gap-2" aria-live="polite">
      {online ? <Badge tone="success" dot>ออนไลน์</Badge> : <Badge tone="warn" dot>ออฟไลน์ · รับออร์เดอร์ต่อได้</Badge>}
      {pending > 0 && <Badge tone="info">{syncing ? "กำลังส่ง…" : `รอส่ง ${pending} ออร์เดอร์`}</Badge>}
      {rejected > 0 && <Button size="sm" variant="danger" onClick={onReview}>ส่งไม่สำเร็จ {rejected} · ดูและแก้</Button>}
      {needsLogin && <Badge tone="danger">กรุณาเข้าสู่ระบบใหม่เพื่อส่งออร์เดอร์</Badge>}
      {menuSource === "cache" && <Badge tone="neutral">ใช้เมนูที่บันทึกไว้</Badge>}
    </div>
  );
}
