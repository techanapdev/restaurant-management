// Plain values shared by client and server, kept apart from schema.ts so client bundles do not pull in zod.

/**
 * New passwords: at least 12 characters, no forced mix of character types, up to 72
 * (bcrypt's limit in Supabase Auth). NIST SP 800-63B and OWASP ASVS V2.1 favour length
 * over composition rules; supabase/config.toml sets the same minimum for the auth server.
 * Existing passwords are not re-checked at sign-in.
 */
export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 72;
