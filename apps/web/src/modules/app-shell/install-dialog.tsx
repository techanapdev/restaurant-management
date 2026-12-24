"use client";
import { Dialog } from "@/components/ui";

const GUIDES = {
  apple: { on: "iPad และ iPhone", steps: ["เปิดหน้านี้ใน Safari", "กดปุ่มแชร์ (สี่เหลี่ยมมีลูกศรชี้ขึ้น)", "เลือก “เพิ่มไปยังหน้าจอโฮม” แล้วกด “เพิ่ม”"] },
  other: { on: "Android และคอมพิวเตอร์", steps: ["เปิดหน้านี้ใน Chrome หรือ Edge", "เปิดเมนูของเบราว์เซอร์ (จุดสามจุด)", "เลือก “ติดตั้งแอป” หรือ “เพิ่มลงในหน้าจอหลัก”"] },
};

/** iPadOS calls itself a Mac; a Mac has no touch screen. */
const isApple = () => /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** The steps by hand, this device's first. Opened by a tap, so it only ever renders in the browser. */
export function InstallDialog({ onClose }: { onClose: () => void }) {
  const order = isApple() ? [GUIDES.apple, GUIDES.other] : [GUIDES.other, GUIDES.apple];
  return (
    <Dialog open title="ติดตั้งแอป" description="เปิดจากไอคอนบนหน้าจอ เต็มจอ ไม่มีแถบเบราว์เซอร์" onClose={onClose}>
      <div className="space-y-5">
        {order.map((g) => (
          <section key={g.on}>
            <h3 className="font-medium">{g.on}</h3>
            <ol className="mt-1 list-decimal space-y-1 pl-5 text-stone-700">{g.steps.map((s) => <li key={s}>{s}</li>)}</ol>
          </section>
        ))}
        <p className="rounded-lg bg-stone-50 p-3 text-sm text-stone-700">
          บางเครื่องแยกข้อมูลของแอปออกจากเบราว์เซอร์ ถ้าเปิดแอปแล้วยังไม่ได้เข้าสู่ระบบ ให้เข้าสู่ระบบและลงทะเบียนเครื่องจากในแอปอีกครั้ง
        </p>
      </div>
    </Dialog>
  );
}
