"use client";
import { Button, Dialog, Icon, useToast } from "@/components/ui";

export interface Secret { kind: "key" | "webhook"; value: string }

const TEXT = {
  key: { title: "คีย์ใหม่ของร้าน", what: "ส่งคีย์นี้ให้ผู้ดูแลระบบปลายทางทางช่องที่ปลอดภัย ใครมีคีย์นี้อ่านยอดขายของร้านได้" },
  webhook: { title: "รหัสตรวจลายเซ็น", what: "ให้ผู้ดูแลระบบปลายทางใช้ตรวจว่าข้อมูลมาจากร้านจริง" },
};

/** A key or signing secret, readable this once. */
export function SecretDialog({ secret, onClose }: { secret: Secret | null; onClose: () => void }) {
  const toast = useToast();
  if (!secret) return null;
  const copy = () => navigator.clipboard.writeText(secret.value).then(() => toast.success("คัดลอกแล้ว"), () => toast.error("คัดลอกไม่ได้", "เลือกข้อความแล้วคัดลอกเอง"));
  return (
    <Dialog open title={TEXT[secret.kind].title} description={TEXT[secret.kind].what} onClose={onClose}
      footer={<><Button variant="secondary" onClick={copy}><Icon name="copy" size={16} /> คัดลอก</Button><Button onClick={onClose}>เก็บไว้แล้ว</Button></>}>
      <p data-secret className="select-all break-all rounded-lg border border-stone-200 bg-stone-50 p-3 font-mono text-sm">{secret.value}</p>
      <p className="mt-3 text-sm font-medium text-amber-800">แสดงครั้งนี้ครั้งเดียว ถ้าหายต้องสร้างใหม่</p>
    </Dialog>
  );
}
