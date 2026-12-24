import { BlockList, isIP } from 'node:net';

/**
 * Messages to other systems. They are signed the way https://www.standardwebhooks.com describes,
 * so receivers can check them with a ready-made library. Server only (node:net).
 */
const enc = new TextEncoder();
const PREFIX = 'whsec_';

const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');

/** 32 random bytes; shown to the shop once. */
export const newWebhookSecret = () => PREFIX + base64(crypto.getRandomValues(new Uint8Array(32)));

export async function webhookHeaders(input: { secret: string; id: string; timestamp: number; body: string }): Promise<Record<string, string>> {
  const key = await crypto.subtle.importKey('raw', Buffer.from(input.secret.slice(PREFIX.length), 'base64'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, enc.encode(`${input.id}.${input.timestamp}.${input.body}`));
  return { 'webhook-id': input.id, 'webhook-timestamp': String(input.timestamp), 'webhook-signature': `v1,${base64(new Uint8Array(mac))}` };
}

// Addresses inside a network, this machine, or reserved (IANA special-purpose registries).
const blocked = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) blocked.addSubnet(net, bits, 'ipv4');
// IPv6: only 2000::/3 is public; inside it, ranges that wrap an IPv4 address or are reserved are not.
const publicV6 = new BlockList();
publicV6.addSubnet('2000::', 3, 'ipv6');
for (const [net, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) blocked.addSubnet(net, bits, 'ipv6');

/** Whether an IP address is one on the open internet. */
export function isPublicAddress(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) return !blocked.check(ip, 'ipv4');
  return family === 6 && publicV6.check(ip, 'ipv6') && !blocked.check(ip, 'ipv6');
}

/** A stand-in receiver on this machine, for tests: http on a loopback address and nothing else. */
export function localReceiver(value: string | undefined): string | null {
  if (!value || !URL.canParse(value)) return null;
  const u = new URL(value);
  return u.protocol === 'http:' && ['127.0.0.1', '[::1]', 'localhost'].includes(u.hostname) ? u.origin : null;
}

/** Why an address can't be sent to, in Thai; null when it can. The name is looked up again at every sending. */
export function webhookUrlProblem(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return 'ที่อยู่ไม่ถูกต้อง';
  }
  if (u.protocol !== 'https:') return 'ต้องขึ้นต้นด้วย https://';
  if (u.username || u.password) return 'ใส่ชื่อผู้ใช้หรือรหัสผ่านในที่อยู่ไม่ได้';
  if (u.port) return 'ใช้พอร์ตอื่นนอกจาก 443 ไม่ได้';
  if (u.hash) return 'ใส่ # ในที่อยู่ไม่ได้';
  const host = u.hostname.replace(/\.$/, '');
  if (host.startsWith('[') || isIP(host)) return 'ต้องเป็นชื่อโดเมน ไม่ใช่เลข IP';
  if (!host.includes('.') || /\.(local|localhost|internal|lan|home|test|invalid|example)$/.test(host)) return 'ต้องเป็นโดเมนที่เข้าถึงได้จากอินเทอร์เน็ต';
  return null;
}

/** An API key for a shop; only its hash is kept. */
export const newApiKey = () => `rmk_${Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')}`;
export const API_KEY = /^rmk_[A-Za-z0-9_-]{43}$/;

/** A page's end, as an opaque text for the next request. */
export const encodeCursor = (c: { at: string; id: string }) => Buffer.from(`${c.at}|${c.id}`).toString('base64url');
export function decodeCursor(cursor: string): { at: string; id: string } | null {
  const [at, id, ...rest] = Buffer.from(cursor, 'base64url').toString().split('|');
  const good = rest.length === 0 && at && id && !Number.isNaN(Date.parse(at)) && /^[0-9TZ:.+-]+$/.test(at) && /^[0-9a-f-]{36}$/.test(id);
  return good ? { at, id } : null;
}
