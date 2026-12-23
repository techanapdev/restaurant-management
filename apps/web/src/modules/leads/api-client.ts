import { api } from "@/lib/api/client";
import type { LeadBody } from "./schema";

/** Send the landing contact form. */
export const sendLead = (body: LeadBody) => api<{ received: true }>("/leads", { method: "POST", body });
