import { api } from "@/lib/api/client";
import type { LeadBody, LeadStatus, LeadStatusBody } from "./schema";

/** Send the landing contact form. */
export const sendLead = (body: LeadBody) => api<{ received: true }>("/leads", { method: "POST", body });

/** Move a lead along the pipeline (platform admin). */
export const updateLeadStatus = (leadId: string, status: LeadStatus) =>
  api<{ status: LeadStatus }>(`/leads/${leadId}`, { method: "PATCH", body: { status } satisfies LeadStatusBody });
