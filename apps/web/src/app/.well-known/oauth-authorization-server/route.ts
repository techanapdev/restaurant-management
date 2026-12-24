import { serverMetadata } from "@/modules/connections/server/oauth-service";

/** Where and how AI apps sign in (RFC 8414). */
export const GET = () => Response.json(serverMetadata);
