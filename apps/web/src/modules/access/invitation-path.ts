// Plain values shared by client and server, kept apart from schema.ts so client bundles do not pull in zod.

/** The link the owner opens (sent by the setup team; no email service yet). */
export const invitationPath = (token: string) => `/invite/${token}`;
