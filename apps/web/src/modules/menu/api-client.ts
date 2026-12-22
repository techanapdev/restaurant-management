import { api } from "@/lib/api/client";

type Result = { imageUrl: string | null };

export const setMenuImage = (itemId: string, path: string) =>
  api<Result>(`/menu-items/${itemId}/image`, { method: "PUT", body: { path } });

export const removeMenuImage = (itemId: string) => api<Result>(`/menu-items/${itemId}/image`, { method: "DELETE" });
