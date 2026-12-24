"use client";
import { num } from "@/lib/format";
import * as lineApi from "./api-client";
import { MemberSender } from "./member-sender";

/** Send a coupon promotion to members on LINE who agreed to news and offers, one personal coupon each. */
export function LineCouponSender({ promotionId, name, usable, tiers, onIssued }: {
  promotionId: string;
  name: string;
  /** The promotion is on and not over. */
  usable: boolean;
  tiers: ReadonlyArray<{ id: string; name: string }>;
  onIssued: () => void;
}) {
  return (
    <MemberSender id={promotionId} what="คูปอง" usable={usable} tiers={tiers} maxQueued={500} onSent={onIssued}
      confirmation={(n) => ({
        title: `ส่งคูปอง “${name}” ทาง LINE?`,
        description: `ออกคูปองคนละ 1 ใบและส่งข้อความถึงสมาชิก ${num(n)} คน ใช้โควตาข้อความของร้าน ${num(n)} ข้อความ`,
      })}
      noneLeft="ส่งได้เฉพาะสมาชิกที่เชื่อม LINE ยินยอมรับข่าวสาร และยังไม่มีคูปองนี้ที่ยังไม่ใช้"
      fetchStatus={lineApi.fetchCouponStatus} queue={lineApi.queueCoupons} sendRound={lineApi.sendCoupons} />
  );
}
