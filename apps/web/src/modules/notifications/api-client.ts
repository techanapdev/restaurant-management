import { api } from "@/lib/api/client";

export const markAllRead = () => api<{ ok: true }>(`/me/notifications/read`, { method: "POST" });
