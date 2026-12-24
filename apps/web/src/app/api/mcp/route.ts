import { withOpenApiLimit } from "@/lib/api/open-api";
import { answerMcp } from "@/modules/connections/server/mcp-server";

/** /api/mcp — the shop for AI assistants (Model Context Protocol, Authorization: Bearer <API key>). Read-only. */
export const POST = withOpenApiLimit(answerMcp);
