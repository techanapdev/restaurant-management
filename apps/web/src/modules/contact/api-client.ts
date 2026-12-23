import { api } from "@/lib/api/client";
import type { ContactRequestBody } from "@/modules/requests/schema";
import type { ContactChannelsBody } from "./schema";

export const requestContact = (tenantId: string, body: ContactRequestBody) =>
  api<{ id: string }>(`/tenants/${tenantId}/contact-request`, { method: "POST", body });

export const saveChannels = (body: ContactChannelsBody) =>
  api<{ saved: true }>(`/contact-channels`, { method: "PUT", body });
