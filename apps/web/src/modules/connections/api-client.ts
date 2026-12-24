import { api } from "@/lib/api/client";
import type { AiChange, AllowAppBody, DecideBody, NewKeyBody, NewWebhookBody } from "./schema";

/** The key comes back this once. */
export const createKey = (tenantId: string, body: NewKeyBody) => api<{ key: string }>(`/tenants/${tenantId}/api-keys`, { method: "POST", body });
export const revokeKey = (keyId: string) => api<{ id: string }>(`/api-keys/${keyId}`, { method: "DELETE" });

/** The signing secret comes back this once. */
export const createWebhook = (tenantId: string, body: NewWebhookBody) => api<{ id: string; secret: string }>(`/tenants/${tenantId}/webhooks`, { method: "POST", body });
export const setWebhookActive = (endpointId: string, active: boolean) => api<{ id: string }>(`/shop-webhooks/${endpointId}`, { method: "PUT", body: { active } });
export const deleteWebhook = (endpointId: string) => api<{ id: string }>(`/shop-webhooks/${endpointId}`, { method: "DELETE" });
export const testWebhook = (endpointId: string) => api<{ id: string }>(`/shop-webhooks/${endpointId}/test`, { method: "POST" });
export const resendDelivery = (deliveryId: string) => api<{ id: string }>(`/webhook-deliveries/${deliveryId}/resend`, { method: "POST" });

/** Answers the app's address to send the owner on to. */
export const allowApp = (tenantId: string, body: AllowAppBody) => api<{ location: string }>(`/tenants/${tenantId}/ai-apps`, { method: "POST", body });
export const disconnectApp = (appId: string) => api<{ id: string }>(`/ai-apps/${appId}`, { method: "DELETE" });
export const decideChange = (changeId: string, step: DecideBody["step"]) => api<AiChange>(`/ai-changes/${changeId}`, { method: "POST", body: { step } });
