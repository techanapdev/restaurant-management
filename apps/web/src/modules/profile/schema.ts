import { z } from "zod";

export const AvatarBody = z.object({ path: z.string().regex(/^[0-9a-f-]{36}\/[A-Za-z0-9._-]{1,80}$/) });
export const ProfileBody = z.object({ displayName: z.string().trim().min(1).max(80) });
export type ProfileBody = z.infer<typeof ProfileBody>;

export interface MyProfile {
  userId: string;
  email: string;
  displayName: string | null;
  /** Short-lived signed link (the avatars bucket is private). */
  avatarUrl: string | null;
}
