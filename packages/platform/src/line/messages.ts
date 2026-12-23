// LINE Flex Messages the system sends: the "invite a friend" card a member
// shares with shareTargetPicker, and a coupon pushed to a member. Pure: text
// and links in, LINE's JSON out.
//
// LINE's limits kept here: shared cards may only carry URI actions; images must
// be https PNG or JPEG; alt text and button labels are cut to safe lengths.

import { apiBase } from '../http';

const LIFF_ID = /^\d{6,20}-[A-Za-z0-9]{8}$/;
const REFERRAL_CODE = /^REF[A-Z0-9]{6}$/;
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const DEFAULT_COLOR = '#a3231c';

export const isLiffId = (id: string) => LIFF_ID.test(id);

/** The link on the card: opens the shop's LIFF page, carrying the referral code. */
export function claimUrl(liffId: string, code: string): string {
  if (!isLiffId(liffId) || !REFERRAL_CODE.test(code)) throw new Error('invalid LIFF id or referral code');
  return `https://liff.line.me/${liffId}?ref=${code}`;
}

/**
 * The referral code a LIFF page was opened with. LINE first opens the page with
 * the link's own query packed inside `liff.state`, then again with it unpacked.
 */
export function referralFromQuery(search: string): string | null {
  const params = new URLSearchParams(search);
  const packed = params.get('liff.state');
  const inner = packed?.includes('?') ? new URLSearchParams(packed.slice(packed.indexOf('?')).split('#')[0]) : null;
  const code = (params.get('ref') ?? inner?.get('ref') ?? '').trim().toUpperCase();
  return REFERRAL_CODE.test(code) ? code : null;
}

/** A logo LINE can show (https PNG or JPEG), else null: the card then has none. */
export function flexImageUrl(url: string | null | undefined): string | null {
  if (!url || url.length > 2000) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && /\.(png|jpe?g)$/i.test(u.pathname) ? u.href : null;
  } catch {
    return null;
  }
}

export const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
/** A text line of a card. */
export const line = (value: string, style: Record<string, unknown> = {}) => ({ type: 'text', text: value, wrap: true, ...style });

/** The shop's logo and name, and a rule under them. */
export function cardHeader(shop: ShopLook) {
  const logo = flexImageUrl(shop.logoUrl);
  return [
    {
      type: 'box', layout: 'horizontal', spacing: 'md', alignItems: 'center',
      contents: [
        ...(logo ? [{ type: 'image', url: logo, size: '44px', aspectRatio: '1:1', aspectMode: 'cover', flex: 0 }] : []),
        line(cut(shop.shopName.trim() || 'ร้านอาหาร', 60), { weight: 'bold', size: 'md', color: '#1c1917' }),
      ],
    },
    { type: 'separator' },
  ];
}

interface CardInput {
  shopName: string;
  logoUrl?: string | null;
  /** The shop's theme colour. */
  color?: string;
  altText: string;
  title: string;
  /** The big line: "ลด ฿50". */
  offer: string;
  /** Small print, one per line. */
  notes: string[];
  /** The code, in a box of its own. */
  code?: { label: string; value: string };
  button?: { label: string; url: string };
}

export interface FlexMessage {
  type: 'flex';
  altText: string;
  contents: Record<string, unknown>;
}

function card(c: CardInput): FlexMessage {
  const color = c.color && HEX_COLOR.test(c.color) ? c.color : DEFAULT_COLOR;
  return {
    type: 'flex',
    altText: cut(c.altText, 400),
    contents: {
      type: 'bubble',
      body: {
        type: 'box', layout: 'vertical', spacing: 'md',
        contents: [
          ...cardHeader(c),
          line(c.title, { size: 'sm', color: '#57534e' }),
          line(c.offer, { weight: 'bold', size: 'xxl', color }),
          ...(c.code ? [{
            type: 'box', layout: 'vertical', backgroundColor: '#f5f5f4', cornerRadius: 'md', paddingAll: 'md',
            contents: [
              line(c.code.label, { size: 'xs', color: '#78716c', align: 'center' }),
              line(c.code.value, { size: 'xl', weight: 'bold', align: 'center', color: '#1c1917' }),
            ],
          }] : []),
          ...c.notes.filter(Boolean).map((n) => line(n, { size: 'xs', color: '#78716c' })),
        ],
      },
      ...(c.button && {
        footer: {
          type: 'box', layout: 'vertical',
          contents: [{ type: 'button', style: 'primary', color, action: { type: 'uri', label: cut(c.button.label, 20), uri: c.button.url } }],
        },
      }),
    },
  };
}

export interface ShopLook { shopName: string; logoUrl?: string | null; color?: string }

/** The card a member shares: the friend's discount and a button to claim it. */
export function inviteMessage(shop: ShopLook, invite: { liffId: string; code: string; offer: string; notes: string[] }): FlexMessage {
  return card({
    ...shop,
    altText: `ชวนไปร้าน ${shop.shopName}: ${invite.offer} สำหรับสมาชิกใหม่`,
    title: 'เพื่อนชวนมาเป็นสมาชิก รับส่วนลดบิลแรก',
    offer: invite.offer,
    notes: invite.notes,
    button: { label: 'รับส่วนลด', url: claimUrl(invite.liffId, invite.code) },
  });
}

/** A coupon sent to a member; the button opens their member page when LINE Login is set up. */
export function couponMessage(shop: ShopLook, coupon: { name: string; code: string; offer: string; notes: string[]; liffId?: string | null }): FlexMessage {
  return card({
    ...shop,
    altText: `คูปองจาก ${shop.shopName}: ${coupon.offer} โค้ด ${coupon.code}`,
    title: cut(coupon.name, 60),
    offer: coupon.offer,
    code: { label: 'แจ้งโค้ดนี้หรือเบอร์โทรที่ร้าน', value: coupon.code },
    notes: coupon.notes,
    button: coupon.liffId && isLiffId(coupon.liffId)
      ? { label: 'ดูคูปองของฉัน', url: `https://liff.line.me/${coupon.liffId}` } : undefined,
  });
}

export type PostKind = 'news' | 'menu' | 'perk';
export const POST_LABEL: Record<PostKind, string> = { news: 'ข่าวจากร้าน', menu: 'เมนูใหม่', perk: 'สิทธิพิเศษสมาชิก' };

/** News from the shop, sent to a member who agreed to news; always says how to stop. */
export function postMessage(shop: ShopLook, post: { kind: PostKind; title: string; body?: string | null; liffId?: string | null }): FlexMessage {
  const liffId = post.liffId && isLiffId(post.liffId) ? post.liffId : null;
  return card({
    ...shop,
    altText: `${POST_LABEL[post.kind]} ${shop.shopName}: ${post.title}`,
    title: POST_LABEL[post.kind],
    offer: cut(post.title, 80),
    notes: [post.body ?? '', liffId ? 'ไม่อยากรับข่าวสาร ปิดได้ในหน้าสมาชิก' : 'ไม่อยากรับข่าวสาร แจ้งร้านได้ทุกเมื่อ'],
    button: liffId ? { label: 'ดูในหน้าสมาชิก', url: `https://liff.line.me/${liffId}` } : undefined,
  });
}

// ---------------------------------------------------------------------------
// Sending (Messaging API push)
// ---------------------------------------------------------------------------

export type PushOutcome =
  /** Delivered to LINE, now or by an earlier try with the same retry key (409). */
  | { kind: 'sent' }
  /** This message can't be sent; others still can. */
  | { kind: 'failed'; error: string }
  /** Try this message again later. */
  | { kind: 'retry'; error: string }
  /** Nothing more can be sent now: stop, and tell the owner. */
  | { kind: 'stop'; reason: 'token' | 'quota' };

/** What to do after LINE answered a push (status null: no answer). */
export function pushOutcome(status: number | null, message = ''): PushOutcome {
  if (status === null) return { kind: 'retry', error: 'no_answer' };
  if ((status >= 200 && status < 300) || status === 409) return { kind: 'sent' };
  if (status === 401 || status === 403) return { kind: 'stop', reason: 'token' };
  if (status === 429) return /monthly limit/i.test(message) ? { kind: 'stop', reason: 'quota' } : { kind: 'retry', error: 'http_429' };
  if (status >= 500) return { kind: 'retry', error: `http_${status}` };
  return { kind: 'failed', error: `http_${status}` };
}

/** Where the member page loads LINE's SDK from; only this machine can stand in for LINE. */
export const liffSdkHost = (override: string | undefined) => apiBase('https://static.line-scdn.net', override);

/** LINE's API address, or a local stand-in for tests. */
export const lineApiBase = (override: string | undefined) => apiBase('https://api.line.me', override);
