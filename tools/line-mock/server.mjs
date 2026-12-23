// A stand-in for LINE on this machine, to try the member page without LINE (docs/test-accounts.md).
// It answers the calls the app makes to LINE, gives the member page an account picker in place
// of LINE's SDK, and lists the messages "sent" at http://127.0.0.1:3399/. Nothing leaves this machine.
import { createHash } from "node:crypto";
import { createServer } from "node:http";

const PORT = 3399;
// The same ids as supabase/seed-members.sql.
const people = [
  ["คุณฟ้า (เดโม)", "มีแต้ม คูปอง เพื่อนที่ชวน และการจอง"],
  ["คุณเมฆ (เดโม)", "ถูกคุณฟ้าชวน ไม่รับข่าวสาร"],
  ["คุณฝน (เดโม)", "สมาชิกใหม่ ยังไม่มีอะไร"],
  ["ลูกค้าใหม่ (เดโม)", "ยังไม่เคยสมัคร"],
].map(([name, note], i) => ({ name, note, id: "U" + createHash("md5").update(`demo-member-${i + 1}`).digest("hex") }));
const messages = [];

/** Runs in the browser in place of LINE's SDK. */
function sdk(people) {
  const KEY = "line-mock-user";
  const me = () => people.find((p) => p.id === localStorage.getItem(KEY));
  function panel(title, rows) {
    const box = document.createElement("dialog");
    box.style.cssText = "margin:auto;padding:20px;border:0;border-radius:16px;max-width:340px;width:90%;font:16px sans-serif;color:#1c1917;background:#fff";
    const h = document.createElement("p");
    h.textContent = title;
    h.style.cssText = "margin:0 0 12px;font-weight:600";
    box.append(h, ...rows);
    box.addEventListener("close", () => box.remove());
    document.body.append(box);
    box.showModal();
  }
  function pick() {
    panel("LINE จำลอง: เข้าเป็นใคร", people.map((p) => {
      const b = document.createElement("button");
      b.style.cssText = "display:block;width:100%;min-height:52px;margin-top:8px;padding:8px 12px;text-align:left;border:1px solid #d6d3d1;border-radius:10px;background:#fff;color:inherit;font:inherit";
      const s = document.createElement("small");
      s.textContent = p.note;
      s.style.cssText = "display:block;color:#57534e";
      b.append(p.name, s);
      b.onclick = () => { localStorage.setItem(KEY, p.id); location.reload(); };
      return b;
    }));
  }
  const switcher = document.createElement("button");
  switcher.textContent = "LINE จำลอง: เปลี่ยนบัญชี";
  switcher.style.cssText = "position:fixed;right:8px;top:8px;z-index:40;min-height:32px;padding:0 10px;border:0;border-radius:8px;background:#1c1917;color:#fff;font:13px sans-serif";
  switcher.onclick = pick;
  document.body.append(switcher);
  window.liff = {
    init: async () => {},
    isLoggedIn: () => Boolean(me()),
    isInClient: () => false,
    login: pick,
    logout: () => localStorage.removeItem(KEY),
    getIDToken: () => (me() ? `line-mock-id-token.${me().id}.unsigned` : null),
    isApiAvailable: () => true,
    async shareTargetPicker(cards) {
      const link = JSON.stringify(cards).match(/[?&]ref=(REF[A-Z0-9]{6})/);
      const url = link ? `${location.origin}${location.pathname}?ref=${link[1]}` : "";
      const p = document.createElement("p");
      p.style.cssText = "margin:0;word-break:break-all";
      p.textContent = url || "ไม่มีลิงก์ในการ์ด";
      panel("ลิงก์ที่เพื่อนจะได้ เปิดแล้วเปลี่ยนเป็นบัญชีอื่น", [p]);
      return { status: "success" };
    },
  };
}

const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const inbox = () => `<!doctype html><meta charset="utf-8"><title>LINE จำลอง</title>
<body style="font:16px sans-serif;max-width:640px;margin:32px auto;padding:0 16px"><h1 style="font-size:22px">ข้อความที่ระบบส่งเข้า LINE จำลอง</h1>
${messages.length ? "" : "<p>ยังไม่มีข้อความ</p>"}
${messages.toReversed().map((m) => `<p style="border-top:1px solid #ddd;padding-top:12px"><b>${escape(people.find((p) => p.id === m.to)?.name ?? m.to)}</b><br>${escape(m.text)}</p>`).join("")}`;

createServer((req, res) => {
  let body = "";
  req.on("data", (d) => { body += d; });
  req.on("end", () => {
    const send = (status, type, out) => { res.writeHead(status, { "content-type": `${type}; charset=utf-8`, "cache-control": "no-store" }); res.end(out); };
    const json = (status, out) => send(status, "application/json", JSON.stringify(out));
    if (req.url === "/liff/edge/2/sdk.js") return send(200, "text/javascript", `(${sdk})(${JSON.stringify(people)});`);
    if (req.url === "/") return send(200, "text/html", inbox());
    if (req.method !== "POST") return json(404, {});
    if (req.url === "/oauth2/v2.1/verify") {
      const form = new URLSearchParams(body);
      const person = people.find((p) => p.id === (form.get("id_token") ?? "").split(".")[1]);
      if (!person) return json(400, { error: "invalid_request" });
      return json(200, { iss: "https://access.line.me", sub: person.id, aud: form.get("client_id"), exp: Math.floor(Date.now() / 1000) + 3600, name: person.name });
    }
    if (req.url === "/v2/bot/message/push" || req.url === "/v2/bot/message/reply") {
      let m;
      try { m = JSON.parse(body); } catch { return json(400, { message: "invalid" }); }
      for (const x of m.messages ?? []) messages.push({ to: m.to ?? "ตอบในแชท", text: x.altText ?? x.text ?? "" });
      return json(200, {});
    }
    return json(404, {});
  });
}).listen(PORT, "127.0.0.1", () => console.log(`LINE stand-in: http://127.0.0.1:${PORT}/`));
