/*
 * A group of members to send news or coupons to. It only narrows: who may get a message at all
 * (on LINE, agreed to news) is decided by the database. Mirrors app.check_segment.
 */
export const GENDERS = ['female', 'male', 'other'] as const;
export type Gender = (typeof GENDERS)[number];
export const GENDER_LABEL: Record<Gender, string> = { female: 'หญิง', male: 'ชาย', other: 'อื่น ๆ' };

export const MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'] as const;

export interface Segment {
  birthMonth?: number;
  gender?: Gender;
  /** Ate here in the last so many days. */
  cameWithin?: number;
  /** Has not for this many days. */
  awayFor?: number;
  /** At this level now (its id). */
  tier?: string;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const whole = (v: string | null, max: number) => (v !== null && /^[1-9]\d*$/.test(v) && Number(v) <= max ? Number(v) : undefined);

/** The group a link carries; anything it does not understand is left out. Holds nothing about a person. */
export function segmentFromParams(params: { get(name: string): string | null }): Segment {
  const gender = GENDERS.find((g) => g === params.get('gender'));
  const s: Segment = {
    birthMonth: whole(params.get('birthMonth'), 12), gender,
    cameWithin: whole(params.get('cameWithin'), 999), awayFor: whole(params.get('awayFor'), 999),
    tier: UUID.test(params.get('tier') ?? '') ? params.get('tier')! : undefined,
  };
  return Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined));
}

/** The same group as query parameters, "" for everyone. */
export const segmentQuery = (s: Segment) =>
  new URLSearchParams(Object.entries(s).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => [k, String(v)])).toString();

export const isEveryone = (s: Segment) => segmentQuery(s) === '';

/** "เกิดเดือนธันวาคม · หญิง", or "ทุกคน". */
export function describeSegment(s: Segment, tiers: ReadonlyArray<{ id: string; name: string }> = []): string {
  return [
    s.tier && `ระดับ ${tiers.find((t) => t.id === s.tier)?.name ?? 'ที่ลบไปแล้ว'}`,
    s.birthMonth && `เกิดเดือน${MONTHS[s.birthMonth - 1]}`,
    s.gender && GENDER_LABEL[s.gender],
    s.cameWithin && `มาใน ${s.cameWithin} วันนี้`,
    s.awayFor && `ไม่ได้มา ${s.awayFor} วันขึ้นไป`,
  ].filter(Boolean).join(' · ') || 'ทุกคน';
}

/** Bangkok's month, 1-12. */
export const monthNow = (now: Date) => new Date(now.getTime() + 7 * 3_600_000).getUTCMonth() + 1;
