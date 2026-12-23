import { api } from "@/lib/api/client";
import type { ChatBody, TestResult } from "./schema";

export const saveSecret = (tenantId: string, secret: string | null) =>
  api<{ tenantId: string }>(`/tenants/${tenantId}/line-settings/secret`, { method: "PUT", body: { secret } });
export const saveChat = (tenantId: string, body: ChatBody) => api<{ id: string }>(`/tenants/${tenantId}/line-chats`, { method: "PUT", body });
export const removeChat = (chatId: string) => api<{ id: string }>(`/line-chats/${chatId}`, { method: "DELETE" });
/** A fresh one-time code; whatever chat was linked is cut off. */
export const renewCode = (chatId: string) => api<{ id: string }>(`/line-chats/${chatId}/code`, { method: "POST" });
export const sendTest = (chatId: string) => api<TestResult>(`/line-chats/${chatId}/test`, { method: "POST", timeoutMs: 30_000 });
