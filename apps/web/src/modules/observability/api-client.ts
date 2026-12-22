import { api } from "@/lib/api/client";
import type { ClientErrorBody } from "./schema";

export const sendClientError = (body: ClientErrorBody) =>
  api<{ received: boolean }>("/client-errors", { method: "POST", body, timeoutMs: 5000 });
