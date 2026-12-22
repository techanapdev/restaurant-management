// Plain values shared by client and server, kept apart from schema.ts so client bundles do not pull in zod.

/** Bill policy limits as fractions (0.2 = 20 %). The database function set_branch_billing repeats them. */
export const MAX_SERVICE_CHARGE_RATE = 0.2;
export const MAX_VAT_RATE = 0.1;
