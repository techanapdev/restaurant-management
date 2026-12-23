import { z } from "zod";
import { GENDERS } from "@rm/platform/segment";

const Days = z.coerce.number().int().min(1).max(999).optional();
/** A group of members, as query parameters or a body. Unknown filters are refused: dropping one would reach more people. */
export const SegmentBody = z.strictObject({
  birthMonth: z.coerce.number().int().min(1).max(12).optional(),
  gender: z.enum(GENDERS).optional(),
  cameWithin: Days,
  awayFor: Days,
  tier: z.uuid().optional(),
});
