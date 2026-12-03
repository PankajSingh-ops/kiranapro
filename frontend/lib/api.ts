"use client";

import { useAuth } from "./session";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api";

export function mediaUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  const origin = API_URL.replace(/\/api\/?$/, "");
  return path.startsWith("/api/") ? `${origin}${path}` : `${API_URL}${path.startsWith("/") ? "" : "/"}${path}`;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function readError(res: Response): Promise<ApiError> {
  let message = `Request failed (${res.status})`;
  try {
    const body = (await res.json()) as { message?: string | string[] };
    if (Array.isArray(body.message)) message = body.message.join(", ");
    else if (body.message) message = body.message;
  } catch {
    // body was not JSON
  }
  return new ApiError(res.status, message);
}

// Only one refresh request at a time, even if many calls get a 401 together.
let refreshing: Promise<string | null> | null = null;

export function refreshAccessToken(): Promise<string | null> {
  refreshing ??= fetch(`${API_URL}/auth/refresh`, {
    method: "POST",
    credentials: "include",
  })
    .then(async (res) => {
      if (!res.ok) return null;
      const { accessToken } = (await res.json()) as { accessToken: string };
      return accessToken;
    })
    .catch(() => null)
    .then((token) => {
      useAuth.getState().setAccessToken(token);
      return token;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

// A 401 from these means "wrong password" etc., not "token expired"
const NO_REFRESH = ["/auth/login", "/auth/register", "/auth/refresh", "/auth/logout"];

type Options =Omit<RequestInit, "body"> & { body?: unknown };

/**
 * Calls the KiranaPro API. Adds the access token, sends cookies, and if the
 * token has expired, refreshes it once and retries.
 */
export async function api<T>(path: string, options: Options = {}): Promise<T> {
  const send = (token: string | null) => {
    const headers = new Headers(options.headers);
    const isForm = typeof FormData !== "undefined" && options.body instanceof FormData;
    if (options.body !== undefined && !isForm) headers.set("Content-Type", "application/json");
    if (token) headers.set("Authorization", `Bearer ${token}`);
    return fetch(`${API_URL}${path}`, {
      ...options,
      headers,
      credentials: "include",
      body: options.body === undefined ? undefined : isForm ? (options.body as FormData) : JSON.stringify(options.body),
    });
  };

  let res: Response;
  try {
    res = await send(useAuth.getState().accessToken);
    if (res.status === 401 && !NO_REFRESH.includes(path)) {
      const token = await refreshAccessToken();
      if (token) res = await send(token);
    }
  } catch {
    throw new ApiError(0, "Can't reach the server. Check that the backend is running.");
  }

  if (!res.ok) throw await readError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}
