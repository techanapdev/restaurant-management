import { route } from "@/lib/api/route";
import { clock } from "@/modules/shifts/server/shift-service";

/** POST /api/v1/me/clock — the signed-in person clocks in or out, on a device registered to the branch. */
export const POST = route({}, ({ user }) => clock(user.id));
