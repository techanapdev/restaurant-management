import { z } from "zod";
import { Id } from "@/lib/schemas";

export const TenantParams = z.object({ tenantId: Id });
export const ChatParams = z.object({ chatId: Id });

export const SecretBody = z.object({ secret: z.string().trim().toLowerCase().regex(/^[0-9a-f]{32}$/, "ต้องเป็นตัวเลขและ a-f รวม 32 ตัว").nullable() });

export const ChatBody = z.object({
  /** Null adds a chat. */
  id: Id.nullable(),
  label: z.string().trim().min(1, "ตั้งชื่อผู้รับหรือกลุ่ม").max(60),
  /** Null: every branch, including ones opened later. */
  branchIds: z.array(Id).min(1, "เลือกอย่างน้อย 1 สาขา").max(200).nullable(),
  onClose: z.boolean(),
  /** Thai time, "HH:MM". */
  dailyAt: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "เวลาไม่ถูกต้อง").nullable(),
  answers: z.boolean(),
  /** Sales figures in this chat. Off unless the owner turns it on; cash over/short needs it. */
  showSales: z.boolean(),
  showCash: z.boolean(),
});
export type ChatBody = z.infer<typeof ChatBody>;

export interface LineChat extends Omit<ChatBody, "id"> {
  id: string;
  /** Null until someone types the code in the chat. */
  kind: "user" | "group" | null;
  linkedAt: string | null;
  code: { value: string; expiresAt: string } | null;
  lastReport: { status: "queued" | "sending" | "sent" | "failed"; error: string | null; at: string } | null;
}

export interface LineReportSettings {
  tokenSet: boolean;
  secretSetAt: string | null;
  branches: Array<{ id: string; name: string }>;
  chats: LineChat[];
}

export interface TestResult {
  status: "sent" | "failed" | "queued";
  /** Why it was not sent. */
  message: string | null;
}
