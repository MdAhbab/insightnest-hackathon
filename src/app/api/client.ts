// Static client-side API adapter for InsightNest (100% browser-only, zero external backend)

import { staticRequest, staticDownloadUrl } from "../static/router";
import { STATIC_AUTH_KEY } from "../static/types";

export const AUTH_KEY = STATIC_AUTH_KEY;

/** Normalized error thrown by all API calls */
export class ApiError extends Error {
  status: number;
  fieldErrors?: Record<string, string>;

  constructor(status: number, message: string, fieldErrors?: Record<string, string>) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

/** Shape stored in localStorage */
export interface StoredAuth {
  accessToken: string;
  refreshToken: string;
  user: {
    id: number;
    fullName: string;
    email: string;
    roles: string[];
    representedUniversityId?: number | null;
    representedUniversityName?: string | null;
  };
}

function loadAuth(): StoredAuth | null {
  try {
    const raw = localStorage.getItem(AUTH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (
      parsed &&
      typeof parsed === "object" &&
      "accessToken" in parsed &&
      "refreshToken" in parsed &&
      "user" in parsed &&
      typeof (parsed as StoredAuth).accessToken === "string" &&
      typeof (parsed as StoredAuth).refreshToken === "string" &&
      typeof (parsed as StoredAuth).user === "object" &&
      (parsed as StoredAuth).user !== null &&
      typeof (parsed as StoredAuth).user.id === "number" &&
      typeof (parsed as StoredAuth).user.fullName === "string" &&
      typeof (parsed as StoredAuth).user.email === "string" &&
      Array.isArray((parsed as StoredAuth).user.roles)
    ) {
      return parsed as StoredAuth;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearAuth() {
  try {
    localStorage.removeItem(AUTH_KEY);
    localStorage.removeItem("insightnest.session");
  } catch {
    // ignore
  }
}

export function getStoredAuth(): StoredAuth | null {
  return loadAuth();
}

/** Parse error shape {timestamp,status,error,message,path,errors?} */
async function parseError(res: Response): Promise<ApiError> {
  let status = res.status;
  let message = res.statusText || "Request failed";
  let fieldErrors: Record<string, string> | undefined;
  try {
    const body = (await res.json()) as {
      status?: number;
      message?: string;
      errors?: { field: string; defaultMessage: string }[];
    };
    if (body.status) status = body.status;
    if (body.message) message = body.message;
    if (Array.isArray(body.errors) && body.errors.length > 0) {
      fieldErrors = {};
      for (const e of body.errors) {
        if (e.field) fieldErrors[e.field] = e.defaultMessage ?? "Invalid";
      }
    }
  } catch {
    // keep defaults
  }
  return new ApiError(status, message, fieldErrors);
}

/** Fired when a session cannot be renewed so SessionProvider resets cleanly. */
export const SESSION_EXPIRED_EVENT = "insightnest:session-expired";

/** Core static request wrapper — zero network calls */
async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  return staticRequest(path, init);
}

/** GET */
export async function apiGet<T>(path: string): Promise<T> {
  const res = await apiFetch(path, { method: "GET" });
  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

/** POST */
export async function apiPost<T>(path: string, body?: unknown): Promise<T> {
  const init: RequestInit = {
    method: "POST",
    body: body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
  };
  const res = await apiFetch(path, init);
  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

/** PUT */
export async function apiPut<T>(path: string, body?: unknown): Promise<T> {
  const init: RequestInit = {
    method: "PUT",
    body: body !== undefined ? JSON.stringify(body) : undefined,
  };
  const res = await apiFetch(path, init);
  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

/** PATCH */
export async function apiPatch<T>(path: string, body?: unknown): Promise<T> {
  const init: RequestInit = {
    method: "PATCH",
    body: body !== undefined ? JSON.stringify(body) : undefined,
  };
  const res = await apiFetch(path, init);
  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

/** DELETE */
export async function apiDelete<T = void>(path: string): Promise<T> {
  const res = await apiFetch(path, { method: "DELETE" });
  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

/** Upload multipart/form-data */
export async function apiUpload<T>(path: string, formData: FormData): Promise<T> {
  const res = await apiFetch(path, { method: "POST", body: formData });
  if (!res.ok) throw await parseError(res);
  return res.json() as Promise<T>;
}

/** Download a file as an in-browser blob URL */
export async function apiDownloadUrl(path: string): Promise<string> {
  try {
    return await staticDownloadUrl(path);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Download restricted.";
    const status = message.toLowerCase().includes("private") ? 403 : 400;
    throw new ApiError(status, message);
  }
}

/** Backend pagination shape */
export interface PageResponse<T> {
  content: T[];
  page: {
    size: number;
    number: number;
    totalElements: number;
    totalPages: number;
  };
}

/** Unwrap paginated response */
export function unwrapPage<T>(data: PageResponse<T>): { items: T[]; meta: PageResponse<T>["page"] } {
  return { items: data.content, meta: data.page };
}

/** Direct auth request (login / register / persona-login / refresh) */
export async function apiAuthPost<T>(path: string, body: unknown): Promise<T> {
  const res = await staticRequest(path, {
    method: "POST",
    body: JSON.stringify(body),
  });
  if (!res.ok) throw await parseError(res);
  return res.json() as Promise<T>;
}
