// Small HTTP rules shared by the web app's API pipeline and screens. Pure: no I/O.

/**
 * Whether a state-changing request comes from our own pages (CSRF defence).
 * Browsers send `Sec-Fetch-Site` and/or `Origin` on every cross-site write; a
 * request with neither is not from a browser page (curl, the print bridge)
 * and carries no ambient cookies worth forging, so it is allowed.
 * `Origin: null` (sandboxed frames, some redirects) is refused.
 */
export function isSameOriginWrite(header: (name: string) => string | null | undefined): boolean {
  const site = header('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return false;
  const origin = header('origin');
  if (!origin) return true;
  const host = header('x-forwarded-host') ?? header('host');
  try {
    return new URL(origin).host === host;
  } catch {
    return false; // "null" or garbage
  }
}

/**
 * A link stored in the database (notifications) as a path inside this app, or
 * null. Refuses absolute and protocol-relative URLs ("//evil", "/\\evil") and
 * schemes like `javascript:`, so data can never send a user off-site.
 */
export function internalPath(link: string | null | undefined): string | null {
  if (!link || link.length > 2000) return null;
  if (!link.startsWith('/') || link.startsWith('//') || link.startsWith('/\\')) return null;
  // Control characters and backslashes are never in our own paths; browsers treat "\" as "/".
  if (/[\u0000-\u001f\u007f\\]/.test(link)) return null;
  return link;
}

/**
 * An outside API's address. A local stand-in may replace it for tests, but only on
 * this machine, so a wrong setting can never send keys to another host.
 */
export function apiBase(real: string, override: string | undefined): string {
  if (!override) return real;
  try {
    const u = new URL(override);
    return ['localhost', '127.0.0.1'].includes(u.hostname) ? u.origin : real;
  } catch {
    return real;
  }
}
