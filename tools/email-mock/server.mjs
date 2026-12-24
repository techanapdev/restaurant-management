// A stand-in for Resend on this machine, to try news by email without sending any (docs/test-accounts.md).
// It takes the emails the app "sends", shows them at http://127.0.0.1:3398/, and nothing leaves this machine.
// The part before @ decides what happens: bounced…, complained… and full… (a full mailbox) call the app's webhook,
// refused… is refused, noanswer… is taken but never answered the first time, quota… says the quota is used up.
//   RESEND_WEBHOOK_SECRET  the same made-up value as the app's   APP_URL  default http://localhost:3000
import { createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";

const PORT = 3398;
const APP = process.env.APP_URL ?? "http://localhost:3000";
const secret = process.env.RESEND_WEBHOOK_SECRET ?? "";
/** Newest first. */
const emails = [];
/** By idempotency key, as Resend keeps them for a day. */
const seen = new Map();

const text = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const read = async (req) => { let b = ""; for await (const c of req) b += c; return b; };

async function webhook(type, email, extra = {}) {
  const body = JSON.stringify({
    type, created_at: new Date().toISOString(),
    data: { email_id: email.id, from: email.from, to: email.to, subject: email.subject, tags: Object.fromEntries((email.tags ?? []).map((t) => [t.name, t.value])), ...extra },
  });
  const id = `msg_${randomUUID()}`;
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", Buffer.from(secret.replace("whsec_", ""), "base64")).update(`${id}.${timestamp}.${body}`).digest("base64");
  const res = await fetch(`${APP}/api/v1/webhooks/resend`, {
    method: "POST", body, headers: { "content-type": "application/json", "svix-id": id, "svix-timestamp": timestamp, "svix-signature": `v1,${signature}` },
  }).catch(() => null);
  email.webhook = `${type}: ${res?.status ?? "no answer"}`;
}

createServer(async (req, res) => {
  const json = (status, body) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  if (req.method === "POST" && url.pathname === "/emails") {
    const raw = await read(req);
    if (!req.headers.authorization?.startsWith("Bearer ")) return json(401, { name: "missing_api_key", message: "Missing API Key" });
    const key = req.headers["idempotency-key"];
    const before = seen.get(key);
    if (before) return before.raw === raw ? json(200, { id: before.id }) : json(409, { name: "invalid_idempotent_request", message: "Same key, different payload" });
    const email = { ...JSON.parse(raw), key, id: randomUUID(), at: new Date().toISOString() };
    const who = email.to[0].split("@")[0];
    if (who.startsWith("refused")) return json(422, { name: "validation_error", message: "Invalid `to` field" });
    if (who.startsWith("quota")) return json(429, { name: "daily_quota_exceeded", message: "You have reached your daily email sending quota." });
    if (key) seen.set(key, { raw, id: email.id });
    emails.unshift(email);
    if (who.startsWith("noanswer")) return req.socket.destroy();
    json(200, { id: email.id });
    if (who.startsWith("bounced")) setTimeout(webhook, 500, "email.bounced", email, { bounce: { type: "Permanent", subType: "General", message: "" } });
    if (who.startsWith("full")) setTimeout(webhook, 500, "email.bounced", email, { bounce: { type: "Transient", subType: "MailboxFull", message: "" } });
    if (who.startsWith("complained")) setTimeout(webhook, 500, "email.complained", email);
    return;
  }
  if (url.pathname === "/emails.json") return json(200, emails);
  const one = emails.find((e) => url.pathname === `/${e.id}`);
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  if (one) return res.end(one.html);
  res.end(`<!doctype html><meta charset="utf-8"><title>Resend จำลอง</title><body style="font:16px sans-serif;max-width:760px;margin:24px auto;padding:0 16px"><h1>อีเมลที่ "ส่ง" (${emails.length})</h1>${
    emails.map((e) => `<p><a href="/${e.id}">${text(e.subject)}</a><br><small>${text(e.from)} → ${text(e.to.join(", "))} · ${e.at}${e.webhook ? ` · ${text(e.webhook)}` : ""}</small></p>`).join("") || "<p>ยังไม่มี</p>"}`);
}).listen(PORT, "127.0.0.1", () => console.log(`Resend stand-in: http://127.0.0.1:${PORT}/`));
