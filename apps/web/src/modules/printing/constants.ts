// Plain values shared by client and server, kept apart from schema.ts so client bundles do not pull in zod.

/** A bridge is "online" if it asked for jobs within this many seconds. */
export const BRIDGE_ONLINE_SECONDS = 30;
