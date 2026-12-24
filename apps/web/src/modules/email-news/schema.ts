import { z } from "zod";

/** 32 random or derived bytes, base64url. */
export const EmailToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const TokenBody = z.object({ token: EmailToken });
export const TokenParams = z.object({ token: EmailToken });
