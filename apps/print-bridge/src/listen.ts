/** What the server says about where to listen (POST /api/v1/print-bridge/channel). */
export interface Channel {
  url: string;
  key: string;
  topic: string;
}
interface Socket {
  onopen: (() => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
  onclose: (() => void) | null;
  onerror: (() => void) | null;
  send: (text: string) => void;
  close: () => void;
}
export interface ListenDeps {
  channel: () => Promise<Channel>;
  onNudge: () => void;
  open: (url: string) => Socket;
  log?: (msg: string) => void;
}

const BEAT_MS = 25_000;
const RETRY_MS = 5_000;
const RETRY_MAX_MS = 5 * 60_000;

/**
 * Listens on Supabase Realtime for "a slip is waiting". Messages carry nothing: they only make the
 * bridge ask the server sooner. Reconnects by itself; `listening()` is false whenever messages may be missed.
 */
export function listen(deps: ListenDeps) {
  let joined = false;
  let retry = RETRY_MS;

  async function connect() {
    let socket: Socket;
    let topic: string;
    try {
      const c = await deps.channel();
      topic = `realtime:${c.topic}`;
      socket = deps.open(`${c.url}?apikey=${encodeURIComponent(c.key)}&vsn=1.0.0`);
    } catch {
      return again();
    }
    let ref = 0;
    let ended = false;
    let unanswered: string | null = null;
    const say = (to: string, event: string, payload: unknown) => {
      const id = String(++ref);
      socket.send(JSON.stringify({ topic: to, event, payload, ref: id }));
      return id;
    };
    const end = () => {
      if (ended) return;
      ended = true;
      clearInterval(beat);
      if (joined) deps.log?.("listening: lost, asking often until it is back");
      joined = false;
      try { socket.close(); } catch { /* closed already */ }
      again();
    };
    // No answer to the last beat means the line is dead, even if nobody said so. Also covers a join that never answers.
    const beat = setInterval(() => {
      if (unanswered || !joined) return end();
      unanswered = say("phoenix", "heartbeat", {});
    }, BEAT_MS);
    socket.onopen = () => void say(topic, "phx_join", { config: { broadcast: { ack: false, self: false }, presence: { key: "" }, postgres_changes: [], private: false } });
    socket.onclose = end;
    socket.onerror = end;
    socket.onmessage = (e) => {
      let m: { topic?: string; event?: string; ref?: string | null; payload?: { status?: string } };
      try { m = JSON.parse(String(e.data)); } catch { return; }
      if (m.topic === "phoenix") {
        if (m.ref === unanswered) unanswered = null;
      } else if (m.topic !== topic) {
        return;
      } else if (m.event === "phx_reply" && !joined) {
        if (m.payload?.status !== "ok") return end();
        joined = true;
        retry = RETRY_MS;
        deps.log?.("listening for slips");
        deps.onNudge(); // anything queued while nobody listened
      } else if (m.event === "broadcast") {
        deps.onNudge();
      } else if (m.event === "phx_close" || m.event === "phx_error") {
        end();
      }
    };
  }
  function again() {
    setTimeout(() => void connect(), retry);
    retry = Math.min(retry * 2, RETRY_MAX_MS);
  }

  void connect();
  return { listening: () => joined };
}
