/** A counter order's queue number as shown and called: 7 → "007". Mirrors app.queue_text(). */
export const queueText = (n: number): string => String(n).padStart(3, '0');

/** Calls a customer screen has not announced yet. Nothing on its first look: those were called before it opened. */
export const newCalls = (seen: ReadonlySet<string> | null, calls: readonly string[]): string[] =>
  seen ? calls.filter((c) => !seen.has(c)) : [];
