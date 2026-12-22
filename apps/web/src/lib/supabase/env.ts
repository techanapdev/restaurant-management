export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
export const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

/** Sent with every request; the database records it in audit_log.channel. */
export const CHANNEL_HEADERS = { "x-client-channel": "web" };
