import { segmentQuery, type Segment } from "@rm/platform/segment";
import { api } from "@/lib/api/client";
import type { SendStatus, SendRound } from "@/modules/line/schema";
import type { EmailRound } from "@/lib/email/deliver";
import type { NewRewardBody, PostBody, RewardBody } from "./schema";

type Ref = { id: string };

export const createReward = (tenantId: string, body: NewRewardBody) => api<Ref>(`/tenants/${tenantId}/rewards`, { method: "POST", body });
export const updateReward = (rewardId: string, body: RewardBody) => api<Ref>(`/rewards/${rewardId}`, { method: "PUT", body });
export const createPost = (tenantId: string, body: PostBody) => api<Ref>(`/tenants/${tenantId}/member-posts`, { method: "POST", body });
export const updatePost = (postId: string, body: PostBody) => api<Ref>(`/member-posts/${postId}`, { method: "PUT", body });
export const deletePost = (postId: string) => api<Ref>(`/member-posts/${postId}`, { method: "DELETE" });

export const fetchPostStatus = (postId: string, segment: Segment, signal?: AbortSignal) => api<SendStatus>(`/member-posts/${postId}/line?${segmentQuery(segment)}`, { signal });
export const queuePost = (postId: string, segment: Segment) => api<{ queued: number }>(`/member-posts/${postId}/line`, { method: "POST", body: segment });
/** Send the next messages; call until `more` is false. */
export const sendPost = (postId: string, retryFailed = false) =>
  api<SendRound>(`/member-posts/${postId}/line/send`, { method: "POST", body: { retryFailed }, timeoutMs: 60_000 });

/* The same by email, to members who agreed to email. */
export const fetchPostEmailStatus = (postId: string, segment: Segment, signal?: AbortSignal) => api<SendStatus>(`/member-posts/${postId}/email?${segmentQuery(segment)}`, { signal });
export const queuePostEmail = (postId: string, segment: Segment) => api<{ queued: number }>(`/member-posts/${postId}/email`, { method: "POST", body: segment });
export const sendPostEmail = (postId: string, retryFailed = false) =>
  api<EmailRound>(`/member-posts/${postId}/email/send`, { method: "POST", body: { retryFailed }, timeoutMs: 90_000 });
