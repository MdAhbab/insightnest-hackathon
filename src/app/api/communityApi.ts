import { apiDelete, apiGet, apiPost, apiPut } from "./client";

export type BlogCategory =
  | "RESEARCH_NOTE"
  | "METHODOLOGY"
  | "LAB_STORY"
  | "CAREER_GUIDE"
  | "OPEN_SCIENCE";

export interface CommunityUserSummaryDto {
  id: number;
  fullName: string;
  roles: string[];
}

export interface BlogPostDto {
  id: number;
  title: string;
  summary: string;
  bodyMarkdown: string;
  category: BlogCategory;
  tags: string[];
  readMinutes: number;
  author: CommunityUserSummaryDto | null;
  authorFollowerCount: number;
  institution: string | null;
  linkedProjectId: number | null;
  linkedProjectTitle: string | null;
  linkedCampaignId: number | null;
  linkedCampaignTitle: string | null;
  likesCount: number;
  commentsCount: number;
  likedByMe: boolean;
  followingAuthor: boolean;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface BlogCommentDto {
  id: number;
  postId: number;
  author: CommunityUserSummaryDto | null;
  body: string;
  createdAt: string | null;
}

export interface BlogLikeToggleDto {
  liked: boolean;
  likesCount: number;
}

export interface FollowStatusDto {
  following: boolean;
  followerCount: number;
}

export interface SuggestedPersonDto {
  userId: number;
  fullName: string;
  roles: string[];
  headline: string;
  department: string;
  openToCollaborate: boolean;
  followerCount: number;
  blogCount: number;
  projectCount: number;
  following: boolean;
}

export interface ResearchCircleDto {
  name: string;
  topic: string;
  membersCount: number;
  description: string;
}

export interface CommunityNetworkDto {
  suggestedPeople: SuggestedPersonDto[];
  activeCircles: ResearchCircleDto[];
  followingCount: number;
  followerCount: number;
}

export interface UserNetworkDto {
  followers: CommunityUserSummaryDto[];
  following: CommunityUserSummaryDto[];
}

export interface CreateBlogPostPayload {
  title: string;
  summary: string;
  bodyMarkdown: string;
  category: BlogCategory;
  tags?: string;
  institution?: string;
  linkedProjectId?: number | null;
  linkedCampaignId?: number | null;
}

export function blogsList(params?: {
  q?: string;
  category?: string;
  tag?: string;
  authorId?: number;
  followingOnly?: boolean;
  sort?: string;
}): Promise<BlogPostDto[]> {
  const sp = new URLSearchParams();
  if (params?.q?.trim()) sp.set("q", params.q.trim());
  if (params?.category && params.category !== "ALL") sp.set("category", params.category);
  if (params?.tag?.trim()) sp.set("tag", params.tag.trim());
  if (params?.authorId != null) sp.set("authorId", String(params.authorId));
  if (params?.followingOnly) sp.set("followingOnly", "true");
  if (params?.sort) sp.set("sort", params.sort);
  const qs = sp.toString();
  return apiGet<BlogPostDto[]>(`/blogs${qs ? `?${qs}` : ""}`);
}

export function blogsGet(id: number): Promise<BlogPostDto> {
  return apiGet<BlogPostDto>(`/blogs/${id}`);
}

export function blogsCreate(payload: CreateBlogPostPayload): Promise<BlogPostDto> {
  return apiPost<BlogPostDto>("/blogs", payload);
}

export function blogsUpdate(
  id: number,
  payload: Partial<CreateBlogPostPayload>
): Promise<BlogPostDto> {
  return apiPut<BlogPostDto>(`/blogs/${id}`, payload);
}

export function blogsDelete(id: number): Promise<void> {
  return apiDelete<void>(`/blogs/${id}`);
}

export function blogsToggleLike(id: number): Promise<BlogLikeToggleDto> {
  return apiPost<BlogLikeToggleDto>(`/blogs/${id}/like`);
}

export function blogsListComments(id: number): Promise<BlogCommentDto[]> {
  return apiGet<BlogCommentDto[]>(`/blogs/${id}/comments`);
}

export function blogsAddComment(id: number, body: string): Promise<BlogCommentDto> {
  return apiPost<BlogCommentDto>(`/blogs/${id}/comments`, { body });
}

export function blogsDeleteComment(postId: number, commentId: number): Promise<void> {
  return apiDelete<void>(`/blogs/${postId}/comments/${commentId}`);
}

export function communityFollow(userId: number): Promise<FollowStatusDto> {
  return apiPost<FollowStatusDto>(`/community/follow/${userId}`);
}

export function communityUnfollow(userId: number): Promise<FollowStatusDto> {
  return apiDelete<FollowStatusDto>(`/community/follow/${userId}`);
}

export function communityNetwork(): Promise<CommunityNetworkDto> {
  return apiGet<CommunityNetworkDto>("/community/network");
}

export function communityUserNetwork(userId: number): Promise<UserNetworkDto> {
  return apiGet<UserNetworkDto>(`/community/users/${userId}/network`);
}

export function blogCategoryLabel(cat: BlogCategory): string {
  switch (cat) {
    case "RESEARCH_NOTE":
      return "Research Note";
    case "METHODOLOGY":
      return "Methodology";
    case "LAB_STORY":
      return "Lab Story";
    case "CAREER_GUIDE":
      return "Career Guide";
    case "OPEN_SCIENCE":
      return "Open Science";
    default:
      return cat;
  }
}
