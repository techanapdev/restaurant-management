// Contact details people type in, in the one form we store and link to.

/** "@shop", a LINE ID or a LINE link → the link that opens the chat; null when it is none of these. */
export function lineLink(input: string): string | null {
  const s = input.trim();
  if (/^https:\/\/(line\.me|page\.line\.me|lin\.ee)\/\S{1,200}$/.test(s)) return s;
  if (/^@[a-z0-9._-]{2,30}$/i.test(s)) return `https://line.me/R/ti/p/${encodeURIComponent(s.toLowerCase())}`;
  if (/^[a-z0-9._-]{4,20}$/i.test(s)) return `https://line.me/ti/p/~${s.toLowerCase()}`;
  return null;
}

/** "081-234 5678" → "0812345678"; null when it can't be a phone number. */
export function phoneNumber(input: string): string | null {
  const s = input.replace(/[\s()-]/g, "");
  return /^\+?[0-9]{9,15}$/.test(s) ? s : null;
}
