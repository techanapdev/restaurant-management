import type { AccountingRow } from "@rm/restaurant";
import { z } from "zod";

export const AccountingQuery = z.object({ month: z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/, "เลือกเดือน") });
export type { AccountingRow };
