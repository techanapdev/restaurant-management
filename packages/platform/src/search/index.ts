// Finding a page, an action or a dish by typing part of its name (the search box, ⌘K / Ctrl+K).

export interface Searchable {
  title: string;
  /** Other words people may type for it: "pos", "เก็บเงิน", "เปิดโต๊ะ". */
  keywords?: readonly string[];
  /** Where it lives, e.g. the branch name; matches too, but counts for less. */
  context?: string;
}

// Thai tone marks and the silent mark: people often leave them out or put the wrong one.
const MARKS = /[\u0E47-\u0E4E]/g;

/** Lower case, no spaces, punctuation or Thai tone marks: "ปิด รอบ" and "ปิดรอบ" are the same. */
export function normalize(text: string): string {
  return text.normalize("NFC").toLowerCase().replace(MARKS, "").replace(/[\s\p{P}\p{S}]+/gu, "");
}

/** How well one piece of text answers one word of the query; 0 when it doesn't. */
function scoreText(text: string, word: string, weight: number): number {
  const t = normalize(text);
  if (!t || !word) return 0;
  if (t === word) return 100 * weight;
  if (t.startsWith(word)) return 80 * weight;
  const at = t.indexOf(word);
  if (at >= 0) return (60 - Math.min(at, 20)) * weight;
  // Letters in order with gaps ("pos" in "p-o-s screen"), only for words of 3 letters or more.
  if (word.length >= 3 && inOrder(t, word)) return 20 * weight;
  return 0;
}

function inOrder(text: string, word: string): boolean {
  let i = 0;
  for (const ch of text) if (ch === word[i] && ++i === word.length) return true;
  return false;
}

/** 0 when the entry doesn't match; higher is better. Every word of the query must match somewhere. */
export function searchScore(entry: Searchable, query: string): number {
  const words = query.split(/\s+/).map(normalize).filter(Boolean);
  if (words.length === 0) return 0;
  let total = 0;
  for (const word of words) {
    const best = Math.max(
      scoreText(entry.title, word, 3),
      ...(entry.keywords ?? []).map((k) => scoreText(k, word, 2)),
      entry.context ? scoreText(entry.context, word, 1) : 0,
    );
    if (best === 0) return 0;
    total += best;
  }
  return total;
}

/** The entries that match, best first; ties keep their order. An empty query keeps them all. */
export function searchRank<T extends Searchable>(entries: readonly T[], query: string, limit = 50): T[] {
  if (!normalize(query)) return entries.slice(0, limit);
  return entries
    .map((entry, i) => ({ entry, i, score: searchScore(entry, query) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, limit)
    .map((r) => r.entry);
}

export interface Shortcut {
  /** The key held with K: ⌘ on Apple devices, Ctrl elsewhere. */
  modifier: "meta" | "ctrl";
  /** What to show on screen: "⌘K" or "Ctrl K". */
  label: string;
}

/** The search shortcut for the device's system, from `navigator.userAgentData.platform` or `navigator.platform`. */
export function searchShortcut(platform: string | undefined): Shortcut {
  return /mac|iphone|ipad|ipod|ios/i.test(platform ?? "") ? { modifier: "meta", label: "⌘K" } : { modifier: "ctrl", label: "Ctrl K" };
}

/** Whether a keydown opens the search: ⌘K on Apple devices, Ctrl+K elsewhere. */
export function isSearchShortcut(e: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }, shortcut: Shortcut): boolean {
  if (e.altKey || e.shiftKey || e.key.toLowerCase() !== "k") return false;
  return shortcut.modifier === "meta" ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
}
