export function receiptsHref(s: { partner: string; shop?: string; page?: number }) {
  const q = new URLSearchParams({ partner: s.partner });
  if (s.shop) q.set("shop", s.shop);
  if (s.page && s.page > 1) q.set("page", String(s.page));
  return `/partner/receipts?${q}`;
}
