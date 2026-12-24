import type { ReactNode } from "react";
import { Panel } from "@/components/ui";
import { Code } from "./code";

const ASK = ["เมื่อวานขายได้เท่าไร เทียบกับวันเดียวกันของสัปดาห์ก่อน", "เดือนนี้ลูกค้าชอบเนื้อสัตว์อะไร และสั่งเผ็ดแค่ไหน", "เมนูไหนไม่มีคนสั่งเลยใน 30 วัน", "ช่วงบ่ายขายอะไรดี ควรทำเซ็ตอะไร", "ลูกค้าที่กลับมาซ้ำมักเริ่มจากเมนูไหน", "ขึ้นราคาหมวดเครื่องดื่ม 5% ปัดเป็น 5 บาท", "วันนี้กุ้งหมด ปิดเมนูกุ้งที่สาขาสยาม", "อยากเปิดร้านกะเพรา 20 ที่นั่ง ช่วยตั้งร้านให้หน่อย"];

/** Asking about the shop from the AI assistant the owner already uses. `children`: the apps connected now. */
export function AiGuide({ mcpUrl, children }: { mcpUrl: string; children: ReactNode }) {
  return (
    <Panel title="แอป AI ที่เชื่อมอยู่" description="ถามเรื่องร้าน หรือให้ช่วยแก้ราคา เมนู และโปรโมชัน จาก AI ที่ใช้อยู่แล้ว ไม่มีข้อมูลลูกค้า">
      {children}
      <div className="mt-4 grid gap-6 border-t border-stone-100 pt-5 text-sm text-stone-700 lg:grid-cols-2">
        <section className="min-w-0 space-y-2">
          <h3 className="font-medium text-stone-900">วิธีเชื่อม</h3>
          <Code>{mcpUrl}</Code>
          <ol className="list-decimal space-y-1 pl-5">
            <li>คัดลอกที่อยู่ด้านบน</li>
            <li>Claude: เปิดการตั้งค่า Connectors แล้วเพิ่ม custom connector · ChatGPT: เปิด developer mode แล้วเพิ่มแอปด้วยที่อยู่นี้</li>
            <li>เข้าสู่ระบบด้วยบัญชีเจ้าของร้าน เลือกร้าน สาขา และสิทธิ์ แล้วกดอนุญาต</li>
          </ol>
          <p>Claude Code</p>
          <Code>{`claude mcp add --transport http restaurant \\\n  ${mcpUrl}`}</Code>
          <p className="text-stone-600">แอปที่ล็อกอินแบบนี้ไม่ได้ ให้สร้างคีย์ API แล้วส่งเป็น Authorization: Bearer แทน (อ่านได้อย่างเดียว)</p>
        </section>
        <section className="min-w-0 space-y-2">
          <h3 className="font-medium text-stone-900">ลองถาม</h3>
          <ul className="divide-y divide-stone-100">{ASK.map((q) => <li key={q} className="py-2">{q}</li>)}</ul>
          <p className="text-stone-600">คำสั่งแก้ใช้ได้เมื่อเปิดสิทธิ์ตอนเชื่อม AI จะแสดงค่าก่อนและหลังให้ยืนยันก่อน ข้อมูลที่ AI อ่านจะไปอยู่กับผู้ให้บริการ AI ที่คุณเลือก ยกเลิกได้ทุกเมื่อ</p>
        </section>
      </div>
    </Panel>
  );
}
