import { api } from "@/lib/api/client";
import type { NewKeyBody, NewWebhookBody } from "./schema";

/** The key comes back this once. */
export const createKey = (tenantId: string, body: NewKeyBody) => api<{ key: string }>(`/tenants/${tenantId}/api-keys`, { method: "POST", body });
export const revokeKey = (keyId: string) => api<{ id: string }>(`/api-keys/${keyId}`, { method: "DELETE" });

/** The signing secret comes back this once. */
export const createWebhook = (tenantId: string, body: NewWebhookBody) => api<{ id: string; secret: string }>(`/tenants/${tenantId}/webhooks`, { method: "POST", body });
export const setWebhookActive = (endpointId: string, active: boolean) => api<{ id: string }>(`/shop-webhooks/${endpointId}`, { method: "PUT", body: { active } });
export const deleteWebhook = (endpointId: string) => api<{ id: string }>(`/shop-webhooks/${endpointId}`, { method: "DELETE" });
export const testWebhook = (endpointId: string) => api<{ id: string }>(`/shop-webhooks/${endpointId}/test`, { method: "POST" });
export const resendDelivery = (deliveryId: string) => api<{ id: string }>(`/webhook-deliveries/${deliveryId}/resend`, { method: "POST" });
