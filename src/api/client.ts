// Shared, authenticated fetch wrapper for every call to the backend --
// same pattern as the web app's api-wrapper.ts: attach the stored
// Cognito access token as a Bearer header, talk to the one real backend
// every other MATILDA client already calls.

import { API_BASE_URL } from './config';
import { getAccessToken } from './auth';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch<T = unknown>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const token = await getAccessToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    // 2026-12-27: every real route this session checked kept coming back
    // 401/working fine when hit directly, repeatedly, from outside the
    // phone -- yet the phone itself kept hitting a genuine 404 on
    // different real routes throughout the same evening, each time
    // right after the backend had actually been broken moments earlier
    // (crash loops, redeploys). The likely explanation: iOS's own
    // NSURLSession cache stored one of those real, legitimate error
    // responses from while the server WAS down, and kept replaying it
    // for that exact URL+method even after the server recovered --
    // Express's default error page sends no explicit cache-control of
    // its own, so the platform's normal caching heuristics were free to
    // treat it as cacheable. These two headers ask the cache to
    // revalidate rather than reuse a stored response outright.
    'Cache-Control': 'no-cache',
    Pragma: 'no-cache',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  // Belt-and-suspenders for GET requests specifically, since a cache
  // can choose how strictly to honor the request-side headers above:
  // a timestamp query param makes every GET a genuinely new URL that
  // could never have a prior cached entry at all, regardless of how
  // the cache interprets Cache-Control/Pragma.
  const method = init.method || 'GET';
  const cacheBustedPath =
    method === 'GET' ? `${path}${path.includes('?') ? '&' : '?'}_=${Date.now()}` : path;
  const url = `${API_BASE_URL}${cacheBustedPath}`;
  const response = await fetch(url, { ...init, headers });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    // 2026-12-27 diagnostic (Darren's recurring, unexplained "Request
    // failed (404)" on Ask Iris, with the backend's own CloudWatch logs
    // showing nothing matching it at all): clone the response before
    // reading it, so this logging never interferes with the real
    // .json() parse below -- a stream can only be read once. Prints the
    // exact method/URL/status/body to the Metro console (visible in the
    // terminal running `npx expo start`, even on a real device over the
    // tunnel) every single time any call fails, so the next occurrence
    // gives a definitive answer instead of another guess: is this really
    // a 404, which exact path triggered it, and what the server actually
    // sent back. Remove once the real cause is confirmed and fixed.
    try {
      const rawBody = await response.clone().text();
      console.error(
        `[apiFetch] ${method} ${url} -> HTTP ${response.status}\nBody: ${rawBody.slice(0, 500)}`,
      );
    } catch (logErr) {
      console.error(`[apiFetch] ${method} ${url} -> HTTP ${response.status} (could not read body)`);
    }
    try {
      const body = await response.json();
      message = body?.error || body?.message || message;
    } catch {
      // Non-JSON error body -- keep the generic message.
    }
    throw new ApiError(response.status, message);
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return response.json() as Promise<T>;
}

export function apiGet<T = unknown>(path: string): Promise<T> {
  return apiFetch<T>(path, { method: 'GET' });
}

export function apiPost<T = unknown>(
  path: string,
  body?: unknown,
  extraHeaders?: Record<string, string>,
): Promise<T> {
  return apiFetch<T>(path, {
    method: 'POST',
    body: body !== undefined ? JSON.stringify(body) : undefined,
    headers: extraHeaders,
  });
}
