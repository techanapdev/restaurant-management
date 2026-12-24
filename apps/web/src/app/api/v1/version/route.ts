import { publicRoute } from "@/lib/api/route";

/** GET /api/v1/version — public: which build answers. Open screens compare it with their own. */
export const GET = publicRoute({}, async () => ({ build: process.env.NEXT_PUBLIC_BUILD ?? "" }));
