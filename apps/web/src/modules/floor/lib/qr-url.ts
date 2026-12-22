/** Customer ordering link printed on a table's QR sticker. */
export const qrOrderUrl = (origin: string, token: string) => `${origin}/q/${token}`;
