import { route } from "@/lib/api/route";
import { LeadParams, LeadStatusBody } from "@/modules/leads/schema";
import { setLeadStatus } from "@/modules/leads/server/leads-service";

/** PATCH /api/v1/leads/:leadId — move a lead along the pipeline (platform admin; checked in the database). */
export const PATCH = route({ params: LeadParams, body: LeadStatusBody }, ({ supabase, params, body }) =>
  setLeadStatus(supabase, params.leadId, body.status),
);
