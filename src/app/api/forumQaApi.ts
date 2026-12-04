import { apiDelete, apiGet, apiPatch, apiPost, apiPut, type PageResponse } from "./client";
import type { ForumCommentDto, ForumThreadDto } from "./endpoints";

/** Extended ForumThread DTO matching backend ThreadResponse with Q&A fields. */
export interface ForumQaThreadDto extends ForumThreadDto {
  tags?: string | null;
  upvoteCount?: number;
  acceptedCommentId?: number | null;
  upvotedByMe?: boolean;
}

/** Response from POST /api/v1/forums/threads/{id}/upvote */
export interface ForumUpvoteResponse {
  upvoted: boolean;
  upvoteCount: number;
}

export function forumThreadsListQa(params?: {
  page?: number;
  size?: number;
  q?: string;
  category?: string;
  tag?: string;
  status?: string;
  sort?: string;
}): Promise<PageResponse<ForumQaThreadDto>> {
  const sp = new URLSearchParams();
  if (params?.page != null) sp.set("page", String(params.page));
  if (params?.size != null) sp.set("size", String(params.size));
  if (params?.q) sp.set("q", params.q);
  if (params?.category) sp.set("category", params.category);
  if (params?.tag) sp.set("tag", params.tag);
  if (params?.status) sp.set("status", params.status);
  if (params?.sort) sp.set("sort", params.sort);
  const qs = sp.toString();
  return apiGet<PageResponse<ForumQaThreadDto>>(`/forums/threads${qs ? `?${qs}` : ""}`);
}

export function forumThreadsGetQa(id: number): Promise<ForumQaThreadDto> {
  return apiGet<ForumQaThreadDto>(`/forums/threads/${id}`);
}

export function forumThreadsCreateQa(payload: {
  title: string;
  body: string;
  category?: string;
  tags?: string;
}): Promise<ForumQaThreadDto> {
  return apiPost<ForumQaThreadDto>("/forums/threads", payload);
}

export function forumThreadsUpdateQa(
  id: number,
  payload: {
    title: string;
    body: string;
    category?: string;
    tags?: string;
  }
): Promise<ForumQaThreadDto> {
  return apiPut<ForumQaThreadDto>(`/forums/threads/${id}`, payload);
}

export function forumThreadsDeleteQa(id: number): Promise<void> {
  return apiDelete<void>(`/forums/threads/${id}`);
}

export function forumCommentsDeleteQa(threadId: number, commentId: number): Promise<void> {
  return apiDelete<void>(`/forums/threads/${threadId}/comments/${commentId}`);
}

/**
 * Loads thread comments safely across both the live Spring Boot backend
 * (which returns CommentResponse[]) and browser prototype mode (PageResponse).
 */
export async function forumCommentsListSafe(threadId: number): Promise<ForumCommentDto[]> {
  const res = await apiGet<ForumCommentDto[] | PageResponse<ForumCommentDto>>(
    `/forums/threads/${threadId}/comments`
  );
  if (Array.isArray(res)) return res;
  if (res && Array.isArray(res.content)) return res.content;
  return [];
}

/** Authenticated: toggles the signed-in user's upvote on a forum thread. */
export function forumThreadToggleUpvote(threadId: number): Promise<ForumUpvoteResponse> {
  return apiPost<ForumUpvoteResponse>(`/forums/threads/${threadId}/upvote`);
}

/** Authenticated (thread author, FACULTY, or ADMIN): toggles accepted answer on a thread. */
export function forumCommentToggleAccept(
  threadId: number,
  commentId: number
): Promise<ForumQaThreadDto> {
  return apiPatch<ForumQaThreadDto>(
    `/forums/threads/${threadId}/comments/${commentId}/accept`
  );
}

/** Splits comma-separated thread tags into clean display pills. */
export function parseThreadTags(tags?: string | null): string[] {
  if (!tags) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of tags.split(",")) {
    const cleaned = part.trim().replace(/^#+/, "").trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(cleaned);
    }
  }
  return out;
}
