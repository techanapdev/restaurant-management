/**
 * Letting AI apps in by signing in: OAuth 2.1 with PKCE, for the MCP server alone. Apps are known by
 * the address of a document they publish (Client ID Metadata Document), so nothing is registered here.
 */
export const SCOPES = ['shop.read', 'menu.write', 'promo.write', 'setup.write'] as const;
export type Scope = (typeof SCOPES)[number];

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

export interface OAuthClient {
  id: string;
  name: string;
  redirectUris: string[];
}

const parseUrl = (s: string) => (URL.canParse(s) ? new URL(s) : null);

/** Where an app may be sent back to: a web address, or a program on the person's own computer. */
function isRedirectUri(uri: string): boolean {
  const u = parseUrl(uri);
  if (!u || u.hash || u.username || u.password || uri.length > 1000) return false;
  return u.protocol === 'https:' || (u.protocol === 'http:' && LOOPBACK.has(u.hostname));
}

/** The app its document describes; null when it isn't one we can trust to be what it says. */
export function readClientDocument(clientId: string, doc: unknown): OAuthClient | null {
  if (typeof doc !== 'object' || doc === null) return null;
  const d = doc as Record<string, unknown>;
  if (d.client_id !== clientId || !Array.isArray(d.redirect_uris)) return null;
  const redirectUris = d.redirect_uris.filter((u): u is string => typeof u === 'string' && isRedirectUri(u));
  if (redirectUris.length === 0) return null;
  // We take public clients; apps that can do both list the ways they can.
  const methods = Array.isArray(d.token_endpoint_auth_methods_supported) ? d.token_endpoint_auth_methods_supported : [d.token_endpoint_auth_method ?? 'none'];
  if (!methods.includes('none')) return null;
  const said = typeof d.client_name === 'string' ? d.client_name.replace(/[\p{C}\p{Z}]+/gu, ' ').trim().slice(0, 80) : '';
  return { id: clientId, name: said || new URL(clientId).hostname, redirectUris };
}

/** Exactly one the app published; on the person's own computer any port will do (RFC 8252, 7.3). */
export function allowsRedirect(client: OAuthClient, uri: string): boolean {
  if (!isRedirectUri(uri)) return false;
  if (client.redirectUris.includes(uri)) return true;
  const portless = (s: string) => {
    const u = new URL(s);
    if (u.protocol !== 'http:' || !LOOPBACK.has(u.hostname)) return null;
    u.port = '';
    return u.href;
  };
  const want = portless(uri);
  return want !== null && client.redirectUris.some((r) => portless(r) === want);
}

export const isLoopback = (uri: string) => LOOPBACK.has(new URL(uri).hostname);

/** What the app asked for, of what there is; reading when it asked for nothing in particular. Null: nothing we have. */
export function grantScopes(asked: string | undefined): Scope[] | null {
  const words = (asked ?? '').split(' ').filter(Boolean);
  if (words.length === 0) return ['shop.read'];
  const known = SCOPES.filter((s) => words.includes(s));
  // Changing something goes with seeing it.
  return known.length > 0 ? [...new Set<Scope>(['shop.read', ...known])] : null;
}

/** The same MCP server, however its address is written (letter case of the host, a closing slash). */
export function sameResource(asked: string, ours: string): boolean {
  const norm = (s: string) => parseUrl(s)?.href.replace(/\/$/, '');
  return norm(asked) !== undefined && norm(asked) === norm(ours);
}

/** Back to the app, with the answer added to whatever its address had already. */
export function answerUrl(redirectUri: string, answer: Record<string, string | undefined>): string {
  const u = new URL(redirectUri);
  for (const [k, v] of Object.entries(answer)) if (v !== undefined) u.searchParams.set(k, v);
  return u.href;
}

export const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
export const VERIFIER = /^[A-Za-z0-9._~-]{43,128}$/;

export async function challengeOf(verifier: string): Promise<string> {
  return Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))).toString('base64url');
}

/** rma_ access, rmr_ refresh, rmc_ code: 32 random bytes, kept only as hashes. */
export const newSecret = (kind: 'rma' | 'rmr' | 'rmc') => `${kind}_${Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')}`;
export const ACCESS_TOKEN = /^rma_[A-Za-z0-9_-]{43}$/;

const AUTHORIZE = '/oauth/authorize';

/** Where to go after signing in: back to the consent page, and nowhere else a link could name. */
export function afterSignIn(next: string | null | undefined): string {
  if (!next || next.length > 4000 || !next.startsWith(`${AUTHORIZE}?`)) return '/home';
  const u = new URL(next, 'http://x');
  return u.origin === 'http://x' && u.pathname === AUTHORIZE ? u.pathname + u.search : '/home';
}
