import { withOpenApiLimit } from "@/lib/api/open-api";
import { answerMcp } from "@/modules/connections/server/mcp-server";

/** /api/mcp — the shop for AI assistants (Model Context Protocol, Authorization: Bearer <API key, or a token from signing in>). Reads; changes only with the owner's leave. */
export const POST = withOpenApiLimit(answerMcp, "mcp_ip");
