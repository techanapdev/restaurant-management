import { FIRST_PAYMENT_REFUND_DAYS, PAYMENT_GRACE_DAYS } from "@rm/platform/billing";

/** Shown at /refund-policy and inside the payment page (Omise asks for it there). Draft until the owner of the service signs it off. */
export const REFUND_POLICY = [
  `ขอคืนเงินเต็มจำนวนได้ภายใน ${FIRST_PAYMENT_REFUND_DAYS} วันหลังการชำระครั้งแรก`,
  "ยกเลิกได้ทุกเมื่อ มีผลเมื่อสิ้นสุดรอบที่จ่ายไว้ ระหว่างนั้นยังใช้งานได้ตามปกติ",
  "นอกจากการชำระครั้งแรก ไม่คืนเงินตามจำนวนวันที่เหลือ",
] as const;

export const REFUND_DETAILS = [
  { title: "วิธียกเลิก", body: "ถ้าจ่ายด้วยบัตร ปิด “ตัดบัตรทุกเดือน” หรือ “ตัดบัตรทุกปี” ที่หน้าแพ็กเกจ ระบบจะไม่ตัดเงินรอบถัดไป ถ้าจ่ายด้วย PromptPay ไม่ต้องทำอะไร เพราะระบบไม่ตัดเงินอัตโนมัติ" },
  { title: "วิธีขอคืนเงิน", body: "ติดต่อทีมงานผ่านแบบฟอร์มติดต่อในหน้าแรก แจ้งชื่อร้านและวันที่ชำระ รายการบัตรคืนเข้าบัตรเดิม รายการ PromptPay คืนด้วยการโอนเข้าบัญชีธนาคาร" },
  { title: "ถ้าไม่ชำระรอบถัดไป", body: `ร้านใช้งานต่อได้อีก ${PAYMENT_GRACE_DAYS} วันหลังสิ้นสุดรอบที่จ่ายไว้ จากนั้นดูข้อมูลได้ แต่เปิดบิลใหม่ไม่ได้จนกว่าจะชำระ` },
] as const;
