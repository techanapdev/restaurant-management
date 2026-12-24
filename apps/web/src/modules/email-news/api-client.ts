import { api } from "@/lib/api/client";

export const confirm = (token: string) => api<{ confirmed: boolean }>("/email/confirm", { method: "POST", body: { token } });
export const unsubscribe = (token: string) => api<{ stopped: true }>("/email/unsubscribe", { method: "POST", body: { token } });
