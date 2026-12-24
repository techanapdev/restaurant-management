import { Panel } from "@/components/ui";

const PATHS = [
  ["/shop", "ชื่อร้านและสาขา"],
  ["/menu", "เมนู ราคา และสาขาที่ราคาหรือการขายต่างไป"],
  ["/bills?since=2026-12-01T00:00:00%2B07:00", "บิลที่จ่ายหรือยกเลิกแล้ว เรียงจากเก่าไปใหม่ พร้อมรายการและการชำระ"],
] as const;

const Code = ({ children }: { children: string }) => <pre className="overflow-x-auto rounded-lg border border-stone-200 bg-stone-50 p-3 font-mono text-xs leading-relaxed text-stone-800">{children}</pre>;

/** What the other system's developer needs. */
export function ApiGuide({ baseUrl }: { baseUrl: string }) {
  return (
    <Panel title="สำหรับผู้พัฒนาระบบปลายทาง" description="ส่งส่วนนี้ให้คนที่จะเชื่อมระบบ">
      <div className="space-y-5 text-sm text-stone-700">
        <section className="space-y-2">
          <h3 className="font-medium text-stone-900">อ่านข้อมูล</h3>
          <Code>{`curl -H "Authorization: Bearer <คีย์>" "${baseUrl}/shop"`}</Code>
          <dl className="divide-y divide-stone-100">
            {PATHS.map(([path, what]) => (
              <div key={path} className="py-2 sm:flex sm:gap-4"><dt className="break-all font-mono text-xs leading-5 text-stone-900 sm:w-80 sm:shrink-0">GET {path}</dt><dd>{what}</dd></div>
            ))}
          </dl>
          <p>คำตอบอยู่ใน <code>data</code> จำนวนเงินเป็นบาท ถ้า <code>next_cursor</code> ไม่เป็น null ให้เรียกซ้ำพร้อม <code>cursor</code> เพื่อเอาหน้าถัดไป (หน้าละไม่เกิน 100 บิล) เรียกได้ 120 ครั้งต่อนาทีต่อคีย์</p>
          <p>บิลที่จ่ายแล้วอาจถูกยกเลิกภายในวันเดียวกัน ถ้าดึงเป็นรอบ ให้ดึงย้อนหลังทั้งวันแล้วทับด้วย <code>id</code> หรือรับเหตุการณ์ <code>bill.voided</code></p>
        </section>
        <section className="space-y-2">
          <h3 className="font-medium text-stone-900">รับแจ้ง</h3>
          <Code>{`POST <ที่อยู่ปลายทาง>\nwebhook-id, webhook-timestamp, webhook-signature\n\n{ "id": "…", "type": "bill.paid", "created_at": "…", "data": { "id": "…", "total": 250, … } }`}</Code>
          <p>ลายเซ็นเป็นมาตรฐาน Standard Webhooks (HMAC-SHA256) ใช้ไลบรารีสำเร็จรูปตรวจได้ ต้องตอบ 2xx ภายใน 10 วินาที ข้อความเดิมอาจมาซ้ำและลำดับอาจสลับ ให้เช็กซ้ำด้วย <code>webhook-id</code></p>
          <p>เหตุการณ์: <code>bill.paid</code> <code>bill.voided</code> <code>day.closed</code> และ <code>ping</code> ตอนกดทดสอบ</p>
        </section>
      </div>
    </Panel>
  );
}
