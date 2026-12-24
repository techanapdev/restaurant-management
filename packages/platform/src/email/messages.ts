import { POST_LABEL, isLiffId, type PostKind } from '../line';

export interface EmailShop {
  name: string;
  legalName?: string | null;
  /** The shop's theme colour, "#rrggbb". */
  color?: string;
}
export interface EmailContent { subject: string; html: string; text: string }

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** One line, no control characters: safe in a subject or a name. */
const oneLine = (s: string, max: number) => [...s.replace(/[\p{Cc}\u2028\u2029]+/gu, ' ').trim()].slice(0, max).join('');
const shopName = (shop: EmailShop) => oneLine(shop.name, 60) || 'ร้านอาหาร';

const ADDRESS = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;
export const isEmailAddress = (s: string) => ADDRESS.test(s);

/** `"Shop name" <news@…>`: every shop sends from the same address, under its own name. */
export function fromHeader(name: string, address: string): string {
  return `"${oneLine(name, 60).replace(/["\\<>]/g, '')}" <${address}>`;
}

/** Mail programs show their own "unsubscribe" button and post to this address (RFC 8058). */
export const unsubscribeHeaders = (url: string) => ({ 'List-Unsubscribe': `<${url}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });

interface Body {
  shop: EmailShop;
  subject: string;
  /** Small, above the title. */
  label: string;
  title: string;
  body: string;
  button?: { label: string; url: string };
  why: string;
  stop: { label: string; url: string };
}

/** Plain tables and inline styles: what mail programs show alike. No pictures, nothing that tracks. */
function email({ shop, subject, label, title, body, button, why, stop }: Body): EmailContent {
  const color = /^#[0-9a-f]{6}$/i.test(shop.color ?? '') ? shop.color! : '#a3231c';
  const name = shopName(shop);
  const sender = shop.legalName?.trim() ? `${name} (${oneLine(shop.legalName, 120)})` : name;
  const p = (style: string, html: string) => `<p style="margin:0 0 16px;${style}">${html}</p>`;
  return {
    subject: oneLine(subject, 150),
    text: [name, '', label, title, ...(body ? ['', body] : []), ...(button ? ['', `${button.label}: ${button.url}`] : []), '', '--', sender, why, `${stop.label}: ${stop.url}`].join('\n'),
    html: `<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escape(oneLine(subject, 150))}</title></head>`
      + `<body style="margin:0;background:#f5f5f4;color:#1c1917;font-family:sans-serif;font-size:16px;line-height:1.6">`
      + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">`
      + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff"><tr><td style="padding:28px 24px;text-align:left">`
      + p('font-weight:bold', escape(name))
      + p('margin-bottom:4px;font-size:14px;color:#57534e', escape(label))
      + `<h1 style="margin:0 0 16px;font-size:24px;line-height:1.35;color:${color}">${escape(title)}</h1>`
      + (body ? p('white-space:pre-line', escape(body).replace(/\r?\n/g, '<br>')) : '')
      + (button ? p('margin:24px 0 0', `<a href="${escape(button.url)}" style="display:inline-block;padding:12px 24px;background:${color};color:#ffffff;text-decoration:none;font-weight:bold">${escape(button.label)}</a>`) : '')
      + `</td></tr></table>`
      + `<p style="max-width:560px;margin:16px 0 0;font-size:13px;color:#57534e">${escape(sender)}<br>${escape(why)}<br><a href="${escape(stop.url)}" style="color:#57534e">${escape(stop.label)}</a></p>`
      + `</td></tr></table></body></html>`,
  };
}

/** Asks whoever reads that address whether they want the news. Says nothing else: they have not agreed yet. */
export const confirmEmail = (shop: EmailShop, links: { confirm: string; stop: string }) => email({
  shop,
  subject: `ยืนยันอีเมลเพื่อรับข่าวจาก ${shopName(shop)}`,
  label: 'ยืนยันอีเมล',
  title: 'รับข่าวสารทางอีเมลนี้ใช่ไหม',
  body: `มีคนขอรับข่าวสารและโปรโมชันจาก ${shopName(shop)} ทางอีเมลนี้ กดปุ่มด้านล่างเพื่อยืนยันภายใน 24 ชั่วโมง\nถ้าไม่ใช่คุณ ไม่ต้องทำอะไร จะไม่มีข่าวสารส่งมา`,
  button: { label: 'ยืนยันอีเมล', url: links.confirm },
  why: 'ส่งเพราะมีคนใส่อีเมลนี้ในหน้าสมาชิกของร้าน',
  stop: { label: 'ยกเลิกคำขอนี้', url: links.stop },
});

/** A post of the shop, to a member who agreed to news by email. */
export const postEmail = (shop: EmailShop, post: { kind: PostKind; title: string; body?: string | null; liffId?: string | null }, links: { stop: string }) => email({
  shop,
  subject: `${oneLine(post.title, 100)} · ${shopName(shop)}`,
  label: POST_LABEL[post.kind],
  title: oneLine(post.title, 200),
  body: post.body?.trim() ?? '',
  button: post.liffId && isLiffId(post.liffId) ? { label: 'ดูในหน้าสมาชิก', url: `https://liff.line.me/${post.liffId}` } : undefined,
  why: 'คุณได้รับอีเมลนี้เพราะยินยอมรับข่าวสารทางอีเมลของร้าน',
  stop: { label: 'เลิกรับข่าวทางอีเมล', url: links.stop },
});
