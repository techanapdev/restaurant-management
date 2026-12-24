import { Panel } from "@/components/ui";
import { Code } from "./code";

const ASK = ["เมื่อวานขายได้เท่าไร เทียบกับวันเดียวกันของสัปดาห์ก่อน", "เดือนนี้ลูกค้าชอบเนื้อสัตว์อะไร และสั่งเผ็ดแค่ไหน", "เมนูไหนไม่มีคนสั่งเลยใน 30 วัน", "ช่วงบ่ายขายอะไรดี ควรทำเซ็ตอะไร"];

/** Asking about the shop from the AI assistant the owner already uses. */
export function AiGuide({ mcpUrl }: { mcpUrl: string }) {
  return (
    <Panel title="ถามเรื่องร้านผ่าน AI ที่ใช้อยู่ (MCP)" description="ให้ผู้ช่วย AI อ่านยอดขาย เมนู และพฤติกรรมการสั่งของร้าน อ่านได้อย่างเดียว ไม่มีข้อมูลลูกค้า">
      <div className="grid gap-6 text-sm text-stone-700 lg:grid-cols-2">
        <section className="min-w-0 space-y-2">
          <h3 className="font-medium text-stone-900">วิธีเชื่อม</h3>
          <ol className="list-decimal space-y-1 pl-5">
            <li>สร้างคีย์ API ด้านบน ตั้งชื่อตาม AI ที่จะใช้</li>
            <li>ในแอป AI เพิ่ม MCP server ด้วยที่อยู่และคีย์นี้</li>
          </ol>
          <Code>{`${mcpUrl}\nAuthorization: Bearer <คีย์>`}</Code>
          <p>ตัวอย่างสำหรับ Claude Code</p>
          <Code>{`claude mcp add --transport http restaurant \\\n  ${mcpUrl} \\\n  --header "Authorization: Bearer <คีย์>"`}</Code>
          <p className="text-stone-600">ใช้ได้กับแอปที่ใส่ header เองได้ เช่น Claude Code และ Cursor ส่วน ChatGPT ต้องเชื่อมด้วยการล็อกอิน ซึ่งระบบยังไม่รองรับ และ Claude บนเว็บใส่ header ได้เฉพาะบางองค์กร</p>
        </section>
        <section className="min-w-0 space-y-2">
          <h3 className="font-medium text-stone-900">ลองถาม</h3>
          <ul className="divide-y divide-stone-100">{ASK.map((q) => <li key={q} className="py-2">{q}</li>)}</ul>
          <p className="text-stone-600">ข้อมูลที่ AI อ่านจะไปอยู่กับผู้ให้บริการ AI ที่คุณเลือก เพิกถอนคีย์ได้ทุกเมื่อ</p>
        </section>
      </div>
    </Panel>
  );
}
