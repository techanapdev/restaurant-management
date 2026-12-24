import { resourceMetadata } from "@/modules/connections/server/oauth-service";

/** Who signs people in for /api/mcp (RFC 9728): at the root, and under the server's own path. */
export async function GET(_: Request, { params }: RouteContext<"/.well-known/oauth-protected-resource/[[...path]]">) {
  const path = (await params).path?.join("/");
  return path === undefined || path === "api/mcp" ? Response.json(resourceMetadata) : new Response(null, { status: 404 });
}
