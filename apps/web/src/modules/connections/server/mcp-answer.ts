import "server-only";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { ApiError, fromDatabaseError } from "@/lib/api/errors";

/** A tool's answer; what goes wrong is told to the assistant in words it can pass on. */
export async function answer(run: () => Promise<Record<string, unknown>>): Promise<CallToolResult> {
  try {
    const data = await run();
    return { content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data };
  } catch (err) {
    const known = err instanceof ApiError ? err : fromDatabaseError(err as { code?: string; message?: string });
    if (known.status >= 500) console.error("mcp: tool failed", err instanceof Error ? err.message : (err as { code?: string })?.code);
    return { content: [{ type: "text", text: known.message }], isError: true };
  }
}
