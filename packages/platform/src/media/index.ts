// Images: what we accept and how big we store them. Uploads are resized in the
// browser (to WebP; logos to PNG) before they leave the device, so storage and bandwidth stay
// small and the original (with its EXIF location data) never reaches us.

export type ImageKind = 'menu' | 'avatar' | 'logo' | 'floor' | 'cover' | 'promotion' | 'lineMenu';

export const IMAGE_RULES: Record<ImageKind, { maxSide: number; maxBytes: number; quality: number; type: 'image/webp' | 'image/png' | 'image/jpeg' }> = {
  /** Menu photos: sharp on a tablet, ~100-300 KB as WebP. */
  menu: { maxSide: 1200, maxBytes: 2 * 1024 * 1024, quality: 0.82, type: 'image/webp' },
  /** Staff photos: shown small. */
  avatar: { maxSide: 512, maxBytes: 1024 * 1024, quality: 0.85, type: 'image/webp' },
  /** Shop logo: PNG, because LINE messages can't show WebP. */
  logo: { maxSide: 512, maxBytes: 1024 * 1024, quality: 1, type: 'image/png' },
  /** The wide picture on top of the customer pages. */
  cover: { maxSide: 1600, maxBytes: 2 * 1024 * 1024, quality: 0.82, type: 'image/webp' },
  /** Promotion picture: JPEG, because LINE messages can't show WebP. */
  promotion: { maxSide: 1200, maxBytes: 2 * 1024 * 1024, quality: 0.85, type: 'image/jpeg' },
  /** LINE rich menu: LINE takes JPEG or PNG up to 1 MB, up to 2500 px wide. */
  lineMenu: { maxSide: 2500, maxBytes: 1024 * 1024, quality: 0.85, type: 'image/jpeg' },
  /** Things on the floor plan, seen from above: small, and keeps a transparent background. */
  floor: { maxSide: 512, maxBytes: 1024 * 1024, quality: 0.85, type: 'image/webp' },
};

/** Files we take from the picker (before resizing). */
export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'] as const;
/** Largest original we try to resize (a phone photo is 3-12 MB). */
export const MAX_ORIGINAL_BYTES = 25 * 1024 * 1024;

export type ImageCheck = { ok: true } | { ok: false; reason: string };

/** Check a picked file before resizing it. */
export function checkPickedImage(file: { type: string; size: number }): ImageCheck {
  if (!(ACCEPTED_IMAGE_TYPES as readonly string[]).includes(file.type)) {
    return { ok: false, reason: 'รองรับเฉพาะรูป JPEG, PNG, WebP หรือ HEIC' };
  }
  if (file.size > MAX_ORIGINAL_BYTES) return { ok: false, reason: 'ไฟล์ใหญ่เกิน 25 MB' };
  if (file.size === 0) return { ok: false, reason: 'ไฟล์ว่างเปล่า' };
  return { ok: true };
}

/** Scale (w, h) down to fit within `max` on its longest side; never up. */
export function fitWithin(w: number, h: number, max: number): { width: number; height: number } {
  if (w <= 0 || h <= 0) return { width: 0, height: 0 };
  const scale = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

/**
 * Storage path for a new upload. A fresh name every time: links can be cached
 * forever, and a replaced photo never shows stale.
 *   menu:   <tenant>/<menu item>/<id>.webp   (bucket menu-images)
 *   avatar: <user>/<id>.webp                 (bucket avatars)
 *   logo:   <tenant>/logo/<id>.png           (bucket menu-images, public)
 *   floor:  <tenant>/floor-assets/<id>.webp  (bucket menu-images, public)
 *   cover:  <tenant>/cover/<id>.webp         (bucket menu-images, public)
 *   promotion: <tenant>/promotions/<id>.jpg  (bucket menu-images, public)
 *   lineMenu: <tenant>/line-menu/<id>.jpg    (bucket menu-images, public)
 */
export function imagePath(kind: ImageKind, owner: { tenantId?: string; itemId?: string; userId?: string }, id: string): string {
  if (kind === 'menu') {
    if (!owner.tenantId || !owner.itemId) throw new Error('menu images need tenantId and itemId');
    return `${owner.tenantId}/${owner.itemId}/${id}.webp`;
  }
  if (kind === 'floor') {
    if (!owner.tenantId) throw new Error('floor assets need tenantId');
    return `${owner.tenantId}/floor-assets/${id}.webp`;
  }
  if (kind === 'logo') {
    if (!owner.tenantId) throw new Error('logos need tenantId');
    return `${owner.tenantId}/logo/${id}.png`;
  }
  if (kind === 'lineMenu') {
    if (!owner.tenantId) throw new Error('LINE menus need tenantId');
    return `${owner.tenantId}/line-menu/${id}.jpg`;
  }
  if (kind === 'cover' || kind === 'promotion') {
    if (!owner.tenantId) throw new Error('shop pictures need tenantId');
    return kind === 'cover' ? `${owner.tenantId}/cover/${id}.webp` : `${owner.tenantId}/promotions/${id}.jpg`;
  }
  if (!owner.userId) throw new Error('avatars need userId');
  return `${owner.userId}/${id}.webp`;
}

export const IMAGE_BUCKET: Record<ImageKind, string> = { menu: 'menu-images', avatar: 'avatars', logo: 'menu-images', floor: 'menu-images', cover: 'menu-images', promotion: 'menu-images', lineMenu: 'menu-images' };

// Titles that start many names ("คุณต้น"), skipped so initials show the name.
const HONORIFIC = /^(คุณ|น้อง|พี่|นางสาว|นาง|นาย|น\.ส\.|ด\.ช\.|ด\.ญ\.|mrs?\.?|ms\.?|miss|dr\.?)\s*/i;

/** User-perceived characters: a Thai consonant keeps its vowel and tone marks. */
const graphemes = (s: string): string[] =>
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? [...new Intl.Segmenter('th', { granularity: 'grapheme' }).segment(s)].map((g) => g.segment)
    : [...s];

/**
 * Initials for an avatar without a photo: "สมชาย ใจดี" → "สใ", "คุณต้น" → "ต้",
 * "manager" → "MA".
 */
/** Thai vowels written before their consonant; an initial uses the consonant instead. */
const LEADING_VOWEL = /^[เแโใไ]$/;
const skipLeadingVowel = (g: string[]) => (g.length > 1 && LEADING_VOWEL.test(g[0]!) ? g.slice(1) : g);
const lead = (word: string) => skipLeadingVowel(graphemes(word))[0]!;

export function initials(name: string | null | undefined): string {
  const raw = (name ?? '').trim();
  const stripped = raw.replace(HONORIFIC, '').trim();
  const words = (stripped || raw).split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length > 1) return (lead(words[0]!) + lead(words.at(-1)!)).toUpperCase();
  const g = skipLeadingVowel(graphemes(words[0]!));
  return (/^[a-z]/i.test(words[0]!) ? g.slice(0, 2).join('') : g[0]!).toUpperCase();
}
