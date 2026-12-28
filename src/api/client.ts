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
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const url = `${API_BASE_URL}${path}`;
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
        `[apiFetch] ${init.method || 'GET'} ${url} -> HTTP ${response.status}\nBody: ${rawBody.slice(0, 500)}`,
      );
    } catch (logErr) {
      console.error(`[apiFetch] ${init.method || 'GET'} ${url} -> HTTP ${response.status} (could not read body)`);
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
