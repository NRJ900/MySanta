import type { ApiErrorResponse } from '@mysanta/shared';

const API_BASE = import.meta.env.VITE_API_URL || '';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let accessToken: string | null = localStorage.getItem('mysanta_token');

export function setAccessToken(token: string | null) {
  accessToken = token;
  if (token) {
    localStorage.setItem('mysanta_token', token);
  } else {
    localStorage.removeItem('mysanta_token');
  }
}

export function getAccessToken(): string | null {
  return accessToken;
}

let refreshRequest: Promise<string | null> | null = null;

function refreshAccessToken(): Promise<string | null> {
  if (!refreshRequest) {
    refreshRequest = (async () => {
      const res = await fetch(`${API_BASE}/api/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
      });

      if (!res.ok) {
        setAccessToken(null);
        return null;
      }

      const data = (await res.json()) as { accessToken?: unknown };
      if (typeof data.accessToken !== 'string' || data.accessToken.length === 0) {
        throw new ApiClientError(500, 'INVALID_REFRESH_RESPONSE', 'Invalid session refresh response');
      }

      setAccessToken(data.accessToken);
      return data.accessToken;
    })().finally(() => {
      refreshRequest = null;
    });
  }

  return refreshRequest;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const sendRequest = () => {
    const headers = new Headers(options.headers);
    if (options.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    if (accessToken) {
      headers.set('Authorization', `Bearer ${accessToken}`);
    }

    return fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
      credentials: 'include',
    });
  };

  let res = await sendRequest();
  if (res.status === 401 && path !== '/api/auth/refresh') {
    const refreshedToken = await refreshAccessToken();
    if (refreshedToken) {
      res = await sendRequest();
    }
  }

  if (!res.ok) {
    let errBody: ApiErrorResponse | null = null;
    try {
      errBody = (await res.json()) as ApiErrorResponse;
    } catch {
      // ignore non-json error body
    }
    throw new ApiClientError(
      res.status,
      errBody?.error?.code ?? 'REQUEST_FAILED',
      errBody?.error?.message ?? `Request failed with status ${res.status}`,
      errBody?.error?.details
    );
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}
