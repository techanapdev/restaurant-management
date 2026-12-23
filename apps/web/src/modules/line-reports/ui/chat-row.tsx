"use client";
import { Badge, Button, DropdownMenu, Icon } from "@/components/ui";
import { date, time } from "@/lib/format";
import { failureText } from "../lib/failure";
import type { LineChat } from "../schema";

const REPORT = { sent: "ส่งล่าสุด", queued: "รอส่ง", sending: "กำลังส่ง", failed: "ส่งไม่สำเร็จ" } as const;

function summary(chat: LineChat, branchNames: Map<string, string>): string {
  const where = chat.branchIds === null ? "ทุกสาขา" : chat.branchIds.map((id) => branchNames.get(id)).filter(Boolean).join(", ") || "ไม่มีสาขา";
  const when = [chat.onClose && "ทุกครั้งที่ปิดยอด", chat.dailyAt && `ทุกวัน ${chat.dailyAt} น.`].filter(Boolean).join(" และ ") || "ไม่ส่งเอง";
  return [where, when, chat.showSales ? "เห็นยอดขาย" : "ไม่เห็นยอดขาย", chat.answers && "บอทตอบคำถาม"].filter(Boolean).join(" · ");
}

export function ChatRow({ chat, now, branchNames, busy, onEdit, onCode, onTest, onRemove, onCopy }: {
  chat: LineChat;
  now: number;
  branchNames: Map<string, string>;
  busy: boolean;
  onEdit: () => void;
  onCode: () => void;
  onTest: () => void;
  onRemove: () => void;
  onCopy: (text: string) => void;
}) {
  const code = chat.code && Date.parse(chat.code.expiresAt) > now ? chat.code : null;
  return (
    <li className="space-y-3 py-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 font-medium text-stone-900">
            <span className="break-words">{chat.label}</span>
            <Badge tone={chat.linkedAt ? "success" : "warn"}>{chat.linkedAt ? (chat.kind === "group" ? "กลุ่ม" : "ส่วนตัว") : "รอเชื่อม"}</Badge>
          </p>
          <p className="mt-0.5 text-sm text-stone-500">{summary(chat, branchNames)}</p>
          {chat.lastReport && (
            <p className={`mt-0.5 text-sm ${chat.lastReport.status === "failed" ? "text-red-700" : "text-stone-500"}`}>
              {REPORT[chat.lastReport.status]} {date(chat.lastReport.at)} {time(chat.lastReport.at)}
              {chat.lastReport.status !== "sent" && chat.lastReport.error && ` · ${failureText(chat.lastReport.error)}`}
            </p>
          )}
        </div>
        {chat.linkedAt && <Button size="sm" variant="secondary" loading={busy} onClick={onTest}>ส่งทดสอบ</Button>}
        <DropdownMenu trigger={<Icon name="menu" />} triggerClassName="grid size-9 place-items-center rounded-lg text-stone-500 hover:bg-stone-100 pointer-coarse:size-11" label={`ตัวเลือกของ ${chat.label}`} items={[
          { label: "แก้ไข", onSelect: onEdit },
          { label: chat.linkedAt ? "เชื่อมแชทอื่นแทน" : "ขอรหัสใหม่", onSelect: onCode },
          { label: "ลบ", tone: "danger", onSelect: onRemove },
        ]} />
      </div>
      {!chat.linkedAt && (code ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-stone-50 p-3 text-sm">
          <p className="min-w-0 flex-1 basis-52 text-stone-600">
            พิมพ์ข้อความนี้ในแชทกับ LINE OA หรือในกลุ่ม ภายใน {time(code.expiresAt)} น.
            <strong className="mt-1 block font-mono text-lg tracking-wide text-stone-900">เชื่อม {code.value}</strong>
          </p>
          <Button size="sm" variant="secondary" onClick={() => onCopy(`เชื่อม ${code.value}`)}><Icon name="copy" size={15} />คัดลอก</Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-stone-50 p-3 text-sm text-stone-600">
          {chat.code ? "รหัสหมดอายุแล้ว" : "บอทออกจากแชทนี้แล้ว"}
          <Button size="sm" variant="secondary" loading={busy} onClick={onCode}>ขอรหัสใหม่</Button>
        </div>
      ))}
    </li>
  );
}
