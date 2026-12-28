// Is a shop's LINE set up right? The owner pastes ids, a token and a secret from two LINE consoles;
// these rules turn what we stored and what LINE answers into a short list of what works and what to do next.
// Nothing here talks to LINE: the server asks, then hands the answers in.

/** The OA as LINE describes it (GET /v2/bot/info), only the parts we show. */
export interface BotInfo {
  name: string;
  /** "@abc1234", the id people search for in LINE. */
  basicId: string | null;
  pictureUrl: string | null;
}

/** The webhook LINE has on file for the OA (GET /v2/bot/channel/webhook/endpoint). */
export interface WebhookEndpoint {
  url: string | null;
  /** "Use webhook" in the console. LINE's API cannot switch it on. */
  active: boolean;
}

/** What asking LINE gave: an answer, a refusal of the token, or nothing at all. */
export type Asked<T> = { kind: 'ok'; value: T } | { kind: 'refused' } | { kind: 'unreachable' };

export type CheckStatus = 'ok' | 'todo' | 'problem';
export type CheckKey = 'login' | 'liff' | 'token' | 'webhook_url' | 'webhook_on' | 'secret';

export interface SetupCheck {
  key: CheckKey;
  status: CheckStatus;
  title: string;
  /** What to do, in the owner's words; null when there is nothing to do. */
  fix: string | null;
}

export interface SetupInput {
  channelId: string | null;
  liffId: string | null;
  tokenSet: boolean;
  secretSet: boolean;
  /** Null when there is no token to ask with. */
  bot: Asked<BotInfo> | null;
  webhook: Asked<WebhookEndpoint> | null;
  /** The address LINE should send the shop's events to. */
  expectedWebhook: string;
}

const BASIC_ID = /^@[a-z0-9._-]{1,30}$/i;
const PICTURE = /^https:\/\/([a-z0-9-]+\.)*line-scdn\.net\/[^\s"<>]+$/;

/** Where LINE sends the shop's events. */
export const lineWebhookUrl = (siteUrl: string, tenantId: string) => `${siteUrl.replace(/\/+$/, '')}/api/v1/webhooks/line/${tenantId}`;

/** The link that opens "add friend" for the OA in LINE; null for anything that is not a LINE basic id. */
export const addFriendUrl = (basicId: string | null) =>
  basicId && BASIC_ID.test(basicId) ? `https://line.me/R/ti/p/${encodeURIComponent(basicId)}` : null;

/** LINE gives each LIFF app an id that starts with its LINE Login channel's id. */
export const liffBelongsTo = (liffId: string, channelId: string) => liffId.startsWith(`${channelId}-`);

/** LINE accepts only https webhooks; a local address can never be reached by LINE. */
export const canTakeWebhooks = (url: string) => {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !/^(localhost|127\.|10\.|192\.168\.|\[::1\])/.test(u.hostname);
  } catch {
    return false;
  }
};

/** LINE's bot info, keeping only what we trust to show. */
export function readBotInfo(body: unknown): BotInfo | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  if (typeof b.displayName !== 'string' || !b.displayName.trim()) return null;
  return {
    name: b.displayName.trim().slice(0, 100),
    basicId: typeof b.basicId === 'string' && BASIC_ID.test(b.basicId) ? b.basicId : null,
    pictureUrl: typeof b.pictureUrl === 'string' && b.pictureUrl.length <= 500 && PICTURE.test(b.pictureUrl) ? b.pictureUrl : null,
  };
}

export function readWebhookEndpoint(body: unknown): WebhookEndpoint | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  return { url: typeof b.endpoint === 'string' && b.endpoint ? b.endpoint.slice(0, 500) : null, active: b.active === true };
}

/** LINE's test of the webhook (POST /v2/bot/channel/webhook/test), told the owner's way. */
export type WebhookTest = { ok: true } | { ok: false; why: 'secret' | 'not_found' | 'unreachable' | 'other' };

export function readWebhookTest(body: unknown): WebhookTest {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  if (b.success === true) return { ok: true };
  const status = typeof b.statusCode === 'number' ? b.statusCode : 0;
  if (status === 401) return { ok: false, why: 'secret' };
  if (status === 404) return { ok: false, why: 'not_found' };
  if (status === 0) return { ok: false, why: 'unreachable' };
  return { ok: false, why: 'other' };
}

export const webhookTestText: Record<Exclude<WebhookTest, { ok: true }>['why'], string> = {
  secret: 'LINE ส่งถึงระบบแล้ว แต่ Channel secret ไม่ตรงกับ LINE OA นี้ คัดลอกจากแท็บ Basic settings ของ channel เดียวกับ token มาใส่ใหม่',
  not_found: 'ระบบไม่รู้จัก Webhook URL ที่ LINE ใช้ กด “ตั้ง Webhook URL ให้” แล้วทดสอบอีกครั้ง',
  unreachable: 'LINE ติดต่อเว็บของร้านไม่ได้ เว็บต้องเปิดจากอินเทอร์เน็ตได้และเป็น https',
  other: 'LINE ส่งถึงระบบแล้วแต่ไม่สำเร็จ ลองอีกครั้งในอีกสักครู่',
};

const sameUrl = (a: string | null, b: string) => a !== null && a.replace(/\/+$/, '') === b.replace(/\/+$/, '');

/** What works and what to do, in the order the owner sets things up. */
export function lineSetupChecks(input: SetupInput): SetupCheck[] {
  const checks: SetupCheck[] = [];
  const add = (key: CheckKey, status: CheckStatus, title: string, fix: string | null = null) => checks.push({ key, status, title, fix });

  // LINE Login and LIFF: the member page.
  if (!input.channelId) add('login', 'todo', 'ยังไม่ได้ใส่ Channel ID ของ LINE Login', 'สร้าง LINE Login channel ใน Provider เดียวกับ LINE OA แล้วใส่ Channel ID ด้านล่าง');
  else add('login', 'ok', 'ใส่ Channel ID ของ LINE Login แล้ว');
  if (!input.liffId) add('liff', 'todo', 'ยังไม่ได้ใส่ LIFF ID', 'เพิ่ม LIFF app ในแท็บ LIFF ของ LINE Login channel แล้วใส่ LIFF ID ด้านล่าง');
  else if (input.channelId && !liffBelongsTo(input.liffId, input.channelId))
    add('liff', 'problem', 'LIFF ID ไม่ได้อยู่ใน LINE Login channel นี้', `LIFF ID ต้องขึ้นต้นด้วย ${input.channelId}- คัดลอกจากแท็บ LIFF ของ channel เดียวกัน`);
  else add('liff', 'ok', 'ใส่ LIFF ID แล้ว');

  // Messaging API: coupons, news, reports.
  const bot = input.bot;
  if (!input.tokenSet || !bot) add('token', 'todo', 'ยังไม่ได้ใส่ Channel access token', 'ออก Channel access token (long-lived) ในแท็บ Messaging API แล้วใส่ด้านล่าง');
  else if (bot.kind === 'refused') add('token', 'problem', 'LINE ไม่รับ Channel access token ที่ใส่ไว้', 'token อาจถูกออกใหม่หรือยกเลิก ออก token ใหม่แล้วใส่แทน');
  else if (bot.kind === 'unreachable') add('token', 'problem', 'ตอนนี้ติดต่อ LINE ไม่ได้', 'ลองตรวจอีกครั้งในอีกสักครู่');
  else add('token', 'ok', `เชื่อม LINE OA “${bot.value.name}” แล้ว`);

  // The bot and reports need LINE to reach us.
  const webhook = input.webhook;
  if (bot?.kind === 'ok') {
    if (!canTakeWebhooks(input.expectedWebhook)) {
      add('webhook_url', 'problem', 'เว็บนี้รับ webhook จาก LINE ไม่ได้', 'LINE ส่งได้เฉพาะเว็บ https ที่เปิดจากอินเทอร์เน็ต ตั้งค่านี้บนเว็บที่ขึ้นจริงแล้ว');
    } else if (webhook?.kind === 'ok') {
      if (sameUrl(webhook.value.url, input.expectedWebhook)) add('webhook_url', 'ok', 'Webhook URL ใน LINE ถูกต้อง');
      else add('webhook_url', 'todo', webhook.value.url ? 'Webhook URL ใน LINE ชี้ไปที่อื่น' : 'ยังไม่ได้ตั้ง Webhook URL ใน LINE', 'กด “ตั้ง Webhook URL ให้” ระบบจะตั้งใน LINE ให้เอง');
      if (webhook.value.active) add('webhook_on', 'ok', 'เปิด Use webhook แล้ว');
      else add('webhook_on', 'todo', 'ยังไม่ได้เปิด Use webhook', 'เปิด Use webhook ในแท็บ Messaging API ของ LINE Developers Console (LINE ไม่ให้ระบบเปิดแทน)');
    } else {
      add('webhook_url', 'problem', 'อ่านการตั้ง webhook จาก LINE ไม่ได้', 'ลองตรวจอีกครั้งในอีกสักครู่');
    }
  }
  if (input.secretSet) add('secret', 'ok', 'ใส่ Channel secret แล้ว');
  else add('secret', 'todo', 'ยังไม่ได้ใส่ Channel secret', 'คัดลอก Channel secret จากแท็บ Basic settings ของ channel เดียวกับ token มาใส่ที่ “บอทของร้าน”');
  return checks;
}

/** Ready for the member page, and for messages and the bot. */
export function lineReadiness(checks: SetupCheck[]) {
  const ok = (...keys: CheckKey[]) => keys.every((k) => checks.find((c) => c.key === k)?.status === 'ok');
  return { members: ok('login', 'liff'), messages: ok('token'), bot: ok('token', 'webhook_url', 'webhook_on', 'secret') };
}
