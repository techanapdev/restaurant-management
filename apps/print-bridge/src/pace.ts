/** How soon to ask the server for slips again. */
const QUICK_MS = 2_000;
/** Below the 30 seconds after which staff are told the bridge is off. */
const IDLE_MS = 10_000;
/** The server hands a failed slip out again within seconds, without a message. */
const RETRYING_FOR_MS = 60_000;

/** The server tells a listening bridge about new slips, so it only looks now and then; one that cannot listen keeps asking. */
export const nextLook = (now: number, listening: boolean, lastFailedAt: number): number =>
  listening && now - lastFailedAt > RETRYING_FOR_MS ? IDLE_MS : QUICK_MS;

/** A wait that can be cut short. A wake that comes while nobody waits is kept for the next wait. */
export function wakeable() {
  let wake: (() => void) | null = null;
  let kept = false;
  return {
    wake: () => { if (wake) wake(); else kept = true; },
    wait: (ms: number) => new Promise<void>((resolve) => {
      if (kept) { kept = false; return resolve(); }
      const done = () => { clearTimeout(timer); wake = null; resolve(); };
      const timer = setTimeout(done, ms);
      wake = done;
    }),
  };
}
