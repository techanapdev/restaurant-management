import "server-only";
import type { Database } from "@rm/db";
import {
  allowsRedirect, answerUrl, CHALLENGE, challengeOf, grantScopes, newSecret, readClientDocument, sameResource, SCOPES, VERIFIER, type OAuthClient,
} from "@rm/platform/oauth";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { unwrap } from "@/lib/api/route";
import { SITE } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPublicJson } from "@/lib/webhooks/post-public";
import { keyHash } from "@/lib/webhooks/key-hash";
import type { AllowAppBody, AppRequest } from "../schema";

/*
 * Sign-in for AI apps (OAuth 2.1 with PKCE), as the MCP authorization spec asks. We are both the
 * authorization server and the MCP server. Apps are known by a document they publish; there is no registration.
 */

/** Everything an app may ask for; the owner decides what it gets. */
export const SCOPE_WORDS = SCOPES.join(" ");
const MCP_URL = `${SITE.url}/api/mcp`;
export const RESOURCE_METADATA_URL = `${SITE.url}/.well-known/oauth-protected-resource/api/mcp`;

export const resourceMetadata = {
  resource: MCP_URL,
  authorization_servers: [SITE.url],
  scopes_supported: SCOPES,
  bearer_methods_supported: ["header"],
  resource_name: SITE.name,
};

export const serverMetadata = {
  issuer: SITE.url,
  authorization_endpoint: `${SITE.url}/oauth/authorize`,
  token_endpoint: `${SITE.url}/api/oauth/token`,
  response_types_supported: ["code"],
  grant_types_supported: ["authorization_code", "refresh_token"],
  code_challenge_methods_supported: ["S256"],
  token_endpoint_auth_methods_supported: ["none"],
  client_id_metadata_document_supported: true,
  authorization_response_iss_parameter_supported: true,
  scopes_supported: SCOPES,
};

/** Back to the app with an answer; always says it is from us (RFC 9207). */
export const backTo = (redirectUri: string, answer: Record<string, string | undefined>) => answerUrl(redirectUri, { ...answer, iss: SITE.url });

/** The app, when it is who it says and may be answered at this address. Null: tell the person, send nothing back. */
export async function findClient(clientId: string, redirectUri: string): Promise<OAuthClient | null> {
  const client = readClientDocument(clientId, await getPublicJson(clientId));
  return client && allowsRedirect(client, redirectUri) ? client : null;
}

/** What is wrong with a request from a known app, as an OAuth error code; null when it is fine. */
export function requestProblem(r: AppRequest): string | null {
  if (r.response_type !== "code") return "unsupported_response_type";
  if (r.code_challenge_method !== "S256" || !CHALLENGE.test(r.code_challenge ?? "")) return "invalid_request";
  if (r.resource !== undefined && !sameResource(r.resource, MCP_URL)) return "invalid_target";
  return grantScopes(r.scope) ? null : "invalid_scope";
}

/** The owner said yes: remember the app and give it a code to trade for tokens. */
export async function allowApp(db: SupabaseClient<Database>, tenantId: string, { branchId, request, allowed }: AllowAppBody): Promise<{ location: string }> {
  const client = await findClient(request.client_id, request.redirect_uri);
  // Of what the app asked for, what the owner switched on. An app of one branch can't touch what belongs to the whole shop.
  const scopes = grantScopes(request.scope)?.filter((s) => s === "shop.read" || (allowed.includes(s) && (s === "menu.write" || branchId === null)));
  if (!client || !scopes || requestProblem(request)) throw new ApiError(422, "rule_violation", "คำขอจากแอปนี้ใช้ไม่ได้ กลับไปเริ่มเชื่อมจากในแอปอีกครั้ง");
  const code = newSecret("rmc");
  unwrap(await db.rpc("allow_ai_app", {
    // The generated types say a uuid argument is never null; null means every branch.
    p_tenant: tenantId, p_branch: branchId as string, p_client_id: client.id, p_client_name: client.name, p_scopes: scopes,
    p_redirect_uri: request.redirect_uri, p_challenge: request.code_challenge!, p_code_hash: keyHash(code),
  }));
  return { location: backTo(request.redirect_uri, { code, state: request.state }) };
}

export async function disconnectApp(db: SupabaseClient<Database>, id: string) {
  unwrap(await db.rpc("disconnect_ai_app", { p_app: id }));
  return { id };
}

const refuse = (error: string) => Response.json({ error }, { status: 400, headers: { "Cache-Control": "no-store" } });

/** POST /api/oauth/token: trade a code, or a refresh token, for new tokens. */
export async function answerToken(request: Request): Promise<Response> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/x-www-form-urlencoded")) return refuse("invalid_request");
  const text = await request.text();
  if (text.length > 8_000) return refuse("invalid_request");
  const form = new URLSearchParams(text);
  const field = (name: string) => (form.getAll(name).length === 1 ? form.get(name)! : "");
  const clientId = field("client_id");
  if (!clientId) return refuse("invalid_request");
  if (form.has("resource") && !sameResource(field("resource"), MCP_URL)) return refuse("invalid_target");

  const db = createAdminClient();
  const access = newSecret("rma");
  const refresh = newSecret("rmr");
  const tokens = { p_client_id: clientId, p_access_hash: keyHash(access), p_refresh_hash: keyHash(refresh) };
  let granted: { data: string[] | null; error: { code?: string } | null };
  if (field("grant_type") === "authorization_code") {
    const verifier = field("code_verifier");
    if (!field("code") || !field("redirect_uri") || !VERIFIER.test(verifier)) return refuse("invalid_request");
    granted = await db.rpc("exchange_ai_code", { ...tokens, p_code_hash: keyHash(field("code")), p_redirect_uri: field("redirect_uri"), p_challenge: await challengeOf(verifier) });
  } else if (field("grant_type") === "refresh_token") {
    if (!field("refresh_token")) return refuse("invalid_request");
    granted = await db.rpc("refresh_ai_token", { ...tokens, p_token_hash: keyHash(field("refresh_token")) });
  } else {
    return refuse("unsupported_grant_type");
  }
  if (granted.error) {
    // Not "invalid_grant": the app would forget a sign-in that is still good.
    console.error("oauth: token failed", granted.error.code);
    return Response.json({ error: "temporarily_unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  if (!granted.data) return refuse("invalid_grant");
  return Response.json(
    { access_token: access, token_type: "Bearer", expires_in: 3600, refresh_token: refresh, scope: granted.data.join(" ") },
    { headers: { "Cache-Control": "no-store" } },
  );
}
