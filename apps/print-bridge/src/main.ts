/**
 * Print bridge: run on any always-on computer on the shop's network.
 *
 *   node --env-file=print-bridge.env print-bridge.mjs
 *
 * print-bridge.env (from the "เครื่องพิมพ์" page of the branch):
 *   RM_URL=https://your-app.example.com
 *   RM_TOKEN=...            # shown once when the bridge is added
 *   PRINTER_CODEPAGE=26     # optional: the printers' Thai code page number
 *   PRINTER_ALLOW_ANY=0     # optional: 1 allows printer addresses outside the LAN ranges
 *
 * Only outgoing HTTPS to the app and TCP to the printers (port 9100) are
 * needed; nothing has to be reachable from outside the shop.
 */
import { Socket } from "node:net";
import { printWaitingJobs } from "./bridge";
import { listen, type Channel, type ListenDeps } from "./listen";
import { nextLook, wakeable } from "./pace";
import { serverUrlProblem, type PrintJob } from "./jobs";

const url = process.env.RM_URL?.replace(/\/$/, "");
const token = process.env.RM_TOKEN;
if (!url || !token) {
  console.error("ตั้งค่า RM_URL และ RM_TOKEN ก่อน (ดูหน้า เครื่องพิมพ์ ของสาขา)");
  process.exit(1);
}
const urlProblem = serverUrlProblem(url);
if (urlProblem) {
  console.error(urlProblem);
  process.exit(1);
}
const codePage = Number(process.env.PRINTER_CODEPAGE ?? 26);
const allowAnyHost = process.env.PRINTER_ALLOW_ANY === "1";

async function call<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${url}/api/v1/print-bridge/${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => ({}))) as { data?: T; error?: { message?: string } };
  if (!res.ok) throw Object.assign(new Error(json.error?.message ?? `HTTP ${res.status}`), { status: res.status });
  return json.data as T;
}

function send(host: string, port: number, data: Uint8Array): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = new Socket();
    socket.setTimeout(8000, () => socket.destroy(new Error("เครื่องพิมพ์ไม่ตอบ (หมดเวลา)")));
    socket.once("error", reject);
    socket.connect(port, host, () => socket.end(data, () => resolve()));
  });
}

const log = (msg: string) => console.log(`${new Date().toISOString()} ${msg}`);

const pause = wakeable();
const line = listen({
  channel: () => call<Channel>("channel", {}),
  onNudge: pause.wake,
  open: (address) => new WebSocket(address) as unknown as ReturnType<ListenDeps["open"]>,
  log,
});

async function loop() {
  let backoff = 0;
  let lastFailedAt = 0;
  for (;;) {
    try {
      const n = await printWaitingJobs({
        claim: () => call<PrintJob[]>("claim", {}),
        finish: (jobId, ok, error) => {
          if (!ok) lastFailedAt = Date.now();
          return call(`jobs/${jobId}`, { ok, error });
        },
        send,
        codePage,
        serverUrl: url!,
        allowAnyHost,
        log,
      });
      backoff = 0;
      if (n > 0) continue; // more may be waiting
    } catch (err) {
      const status = (err as { status?: number }).status;
      log(`server: ${(err as Error).message}`);
      if (status === 403) process.exit(2); // revoked or wrong token: stop rather than hammer the server
      backoff = Math.min(Math.max(backoff, 2_000) * 2, 60_000);
    }
    if (backoff > 0) await new Promise((r) => setTimeout(r, backoff));
    else await pause.wait(nextLook(Date.now(), line.listening(), lastFailedAt));
  }
}

log(`print bridge → ${url} (code page ${codePage})`);
void loop();
