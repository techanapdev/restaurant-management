import { api } from "@/lib/api/client";
import type { MyProfile, ProfileBody } from "./schema";

export const updateProfile = (body: ProfileBody) => api<MyProfile>(`/me`, { method: "PATCH", body });
export const setAvatar = (path: string) => api<MyProfile>(`/me/avatar`, { method: "PUT", body: { path } });
export const removeAvatar = () => api<MyProfile>(`/me/avatar`, { method: "DELETE" });
