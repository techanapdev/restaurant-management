// LINE Flex Messages the system sends: the "invite a friend" card a member
// shares with shareTargetPicker, and a coupon pushed to a member. Pure: text
// and links in, LINE's JSON out.
//
// LINE's limits kept here: shared cards may only carry URI actions; images must
// be https PNG or JPEG; alt text and button labels are cut to safe lengths.

const LIFF_ID = /^\d{6,20}-[A-Za-z0-9]{8}$/;
const REFERRAL_CODE = /^REF[A-Z0-9]{6}$/;
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const DEFAULT_COLOR = '#b45309';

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

const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
const text = (value: string, style: Record<string, unknown> = {}) => ({ type: 'text', text: value, wrap: true, ...style });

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
  const logo = flexImageUrl(c.logoUrl);
  const shop = cut(c.shopName.trim() || 'ร้านอาหาร', 60);
  return {
    type: 'flex',
    altText: cut(c.altText, 400),
    contents: {
      type: 'bubble',
      body: {
        type: 'box', layout: 'vertical', spacing: 'md',
        contents: [
          {
            type: 'box', layout: 'horizontal', spacing: 'md', alignItems: 'center',
            contents: [
              ...(logo ? [{ type: 'image', url: logo, size: '44px', aspectRatio: '1:1', aspectMode: 'cover', flex: 0 }] : []),
              text(shop, { weight: 'bold', size: 'md', color: '#1c1917' }),
            ],
          },
          { type: 'separator' },
          text(c.title, { size: 'sm', color: '#57534e' }),
          text(c.offer, { weight: 'bold', size: 'xxl', color }),
          ...(c.code ? [{
            type: 'box', layout: 'vertical', backgroundColor: '#f5f5f4', cornerRadius: 'md', paddingAll: 'md',
            contents: [
              text(c.code.label, { size: 'xs', color: '#78716c', align: 'center' }),
              text(c.code.value, { size: 'xl', weight: 'bold', align: 'center', color: '#1c1917' }),
            ],
          }] : []),
          ...c.notes.filter(Boolean).map((n) => text(n, { size: 'xs', color: '#78716c' })),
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

/**
 * LINE's API address. A local stand-in may replace it for tests, but only on
 * this machine, so a wrong setting can never send tokens to another host.
 */
export function lineApiBase(override: string | undefined): string {
  const real = 'https://api.line.me';
  if (!override) return real;
  try {
    const u = new URL(override);
    return ['localhost', '127.0.0.1'].includes(u.hostname) ? u.origin : real;
  } catch {
    return real;
  }
}
