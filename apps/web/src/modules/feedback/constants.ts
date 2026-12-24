/** What each score is called, 1 first. */
export const SCORE_LABELS = ["แย่", "ไม่ค่อยดี", "พอใช้", "ดี", "ดีมาก"] as const;

/** The page a receipt's code opens. */
export const feedbackUrl = (origin: string, token: string) => `${origin}/r/${token}`;
