import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listen, type ListenDeps } from "./listen";
import { nextLook, wakeable } from "./pace";

type Fake = ReturnType<ListenDeps["open"]> & { sent: Array<{ topic: string; event: string; ref: string }>; closed: boolean };
const make = (): Fake => {
  const s: Fake = { onopen: null, onmessage: null, onclose: null, onerror: null, sent: [], closed: false, send: (t) => void s.sent.push(JSON.parse(t)), close: () => { s.closed = true; } };
  return s;
};
const TOPIC = "realtime:print:x";
const hear = (s: Fake, m: object) => s.onmessage?.({ data: JSON.stringify(m) });
const join = (s: Fake, status = "ok") => { s.onopen?.(); hear(s, { topic: TOPIC, event: "phx_reply", ref: "1", payload: { status } }); };

describe("listen", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const start = async () => {
    const sockets: Fake[] = [];
    const onNudge = vi.fn();
    const line = listen({ channel: async () => ({ url: "ws://x", key: "k", topic: "print:x" }), onNudge, open: () => { const s = make(); sockets.push(s); return s; } });
    await vi.advanceTimersByTimeAsync(0);
    return { sockets, onNudge, line };
  };

  it("listens once joined, and looks at once for slips queued before", async () => {
    const { sockets, onNudge, line } = await start();
    expect(line.listening()).toBe(false);
    join(sockets[0]!);
    expect(line.listening()).toBe(true);
    expect(onNudge).toHaveBeenCalledTimes(1);
    hear(sockets[0]!, { topic: TOPIC, event: "broadcast", payload: {} });
    hear(sockets[0]!, { topic: "realtime:print:other", event: "broadcast", payload: {} });
    sockets[0]!.onmessage?.({ data: "not json" });
    expect(onNudge).toHaveBeenCalledTimes(2);
  });
  it("notices a line that went dead without closing, and connects again", async () => {
    const { sockets, line } = await start();
    join(sockets[0]!);
    await vi.advanceTimersByTimeAsync(25_000);
    hear(sockets[0]!, { topic: "phoenix", event: "phx_reply", ref: sockets[0]!.sent.at(-1)!.ref, payload: { status: "ok" } });
    await vi.advanceTimersByTimeAsync(25_000);
    expect(line.listening()).toBe(true);
    await vi.advanceTimersByTimeAsync(25_000); // the second beat was never answered
    expect(line.listening()).toBe(false);
    expect(sockets[0]!.closed).toBe(true);
    await vi.advanceTimersByTimeAsync(5_000);
    join(sockets[1]!);
    expect(line.listening()).toBe(true);
  });
  it("a refused join is tried again, less and less often", async () => {
    const { sockets, line } = await start();
    join(sockets[0]!, "error");
    expect(line.listening()).toBe(false);
    await vi.advanceTimersByTimeAsync(5_000);
    join(sockets[1]!, "error");
    await vi.advanceTimersByTimeAsync(9_000);
    expect(sockets).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sockets).toHaveLength(3);
  });
});

describe("pace", () => {
  it("asks often unless it is listening and nothing failed lately", () => {
    expect(nextLook(100_000, false, 0)).toBe(2_000);
    expect(nextLook(100_000, true, 50_000)).toBe(2_000);
    expect(nextLook(100_000, true, 0)).toBe(10_000);
  });
  it("a wake cuts a wait short, and one that came early is not lost", async () => {
    const p = wakeable();
    p.wake();
    await p.wait(60_000);
    const waiting = p.wait(60_000);
    p.wake();
    await waiting;
  });
});
