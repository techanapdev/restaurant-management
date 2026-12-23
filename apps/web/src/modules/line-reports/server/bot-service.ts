import "server-only";
import {
  NO_SALES_TEXT, botCommand, botEvents, botText, helpText, isLineWebhook, reportMessage, topItemsText, unclosedText,
  type BotCommand, type BotEvent, type BotMessage, type BotScope, type ReportData, type ShopLook,
} from "@rm/platform/line";
import { unwrap } from "@/lib/api/route";
import { replyLineMessage } from "@/lib/line/api";
import { lineSender } from "@/lib/line/shop";
import { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;

/** Whether LINE signed this webhook with the shop's own channel secret. */
export async function isFromLine(tenantId: string, body: string, signature: string | null): Promise<boolean> {
  if (!signature) return false;
  const secret = unwrap(await createAdminClient().rpc("line_bot_secret", { p_tenant: tenantId }));
  return isLineWebhook({ secret, signature, body });
}

/** Thai calendar date, `daysAgo` days back. */
const thaiDate = (daysAgo: number) => new Date(Date.now() + 7 * 3_600_000 - daysAgo * 86_400_000).toISOString().slice(0, 10);

/**
 * Act on a verified webhook. The bot answers only in chats the owner linked, and only
 * about that chat's branches; to anyone else, and to ordinary talk, it says nothing.
 * Replies are free of charge at LINE.
 */
export async function handleBotEvents(tenantId: string, body: string): Promise<void> {
  const events = botEvents(body);
  if (events.length === 0) return;
  const admin = createAdminClient();
  const sender = await lineSender(admin, tenantId);
  for (const event of events) {
    try {
      const message = await answer(admin, tenantId, event, sender.look);
      if (message && event.kind !== "left" && sender.token) await replyLineMessage(sender.token, event.replyToken, message);
    } catch (err) {
      // One event's trouble must not lose the others. Nothing typed in the chat is logged.
      console.error(JSON.stringify({ level: "warn", event: "line_bot_event_failed", tenantId, reason: err instanceof Error ? err.name : "unknown" }));
    }
  }
}

async function answer(admin: Admin, tenantId: string, event: BotEvent, look: ShopLook): Promise<BotMessage | null> {
  if (event.kind === "left") {
    unwrap(await admin.rpc("line_chat_left", { p_tenant: tenantId, p_line_id: event.lineId }));
    return null;
  }
  if (event.kind === "joined") return botText("สวัสดี ให้เจ้าของร้านสร้างรหัสที่หน้า “เชื่อม LINE” แล้วพิมพ์ เชื่อม ตามด้วยรหัส ในกลุ่มนี้");

  const command = botCommand(event.text);
  if (command?.kind === "link") {
    const linked = unwrap(await admin.rpc("link_line_chat", { p_tenant: tenantId, p_code: command.code, p_kind: event.chat, p_line_id: event.lineId })) as
      { already: boolean; label?: string; showSales?: boolean } | null;
    if (!linked) return botText("รหัสไม่ถูกต้องหรือหมดอายุแล้ว ขอรหัสใหม่จากเจ้าของร้าน");
    if (linked.already) return botText("แชทนี้เชื่อมไว้แล้ว");
    return linked.showSales
      ? botText(`เชื่อม “${linked.label}” แล้ว สรุปยอดของร้านจะส่งมาที่แชทนี้ ทุกคนในแชทจะเห็นยอด`, "sales")
      : botText(`เชื่อม “${linked.label}” แล้ว แชทนี้จะรู้ว่าสาขาไหนปิดยอดแล้ว โดยไม่แสดงยอดขาย`, "status");
  }
  if (!command && !event.mentioned) return null;
  const chat = unwrap(await admin.rpc("line_chat_answering", { p_tenant: tenantId, p_line_id: event.lineId })) as { id: string; showSales: boolean } | null;
  return chat ? reply(admin, chat, command?.kind ?? "help", look) : null;
}

/** The database gives a chat without sales no figures; this only words the refusal. */
async function reply(admin: Admin, chat: { id: string; showSales: boolean }, kind: Exclude<BotCommand["kind"], "link">, look: ShopLook): Promise<BotMessage> {
  const scope: BotScope = chat.showSales ? "sales" : "status";
  if (kind === "help") return botText(helpText(scope), scope);
  if (!chat.showSales && kind !== "unclosed") return botText(NO_SALES_TEXT, scope);
  if (kind === "top") {
    return botText(topItemsText((unwrap(await admin.rpc("line_top_items", { p_chat: chat.id })) ?? []) as unknown as Array<{ name: string; qty: number }>), scope);
  }
  const date = thaiDate(kind === "yesterday" ? 1 : 0);
  const data = unwrap(await admin.rpc("line_report_data", { p_chat: chat.id, p_date: date })) as unknown as ReportData | null;
  if (!data) return botText("แชทนี้ยังไม่ได้เชื่อม");
  return kind === "unclosed" ? botText(unclosedText(data), scope) : reportMessage(look, data);
}
