import {
  authFetch,
  authXhrPost,
  buildAuthHeaders,
  buildAuthenticatedHeaders,
  clearAuthSession,
  getAuthSessionSnapshot,
  getAuthToken,
  getSessionUser,
  registerSessionRestorer,
  setAuthToken,
  setSessionUser,
  setUnauthorizedHandler,
  syncAuthSession,
  trackSessionRestore,
} from './authFetch.ts';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export {
  authFetch,
  authXhrPost,
  buildAuthHeaders,
  buildAuthenticatedHeaders,
  clearAuthSession,
  getAuthSessionSnapshot,
  getAuthToken,
  getSessionUser,
  registerSessionRestorer,
  setAuthToken,
  setSessionUser,
  setUnauthorizedHandler,
  syncAuthSession,
  trackSessionRestore,
};

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await authFetch(url, {
    ...options,
    headers,
  });

  const contentType = res.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok) {
      throw new ApiError(String(data.error ?? `Request failed (${res.status})`), res.status);
    }
    return data as T;
  }

  if (!res.ok) {
    const text = await res.text();
    throw new ApiError(text || `Request failed (${res.status})`, res.status);
  }
  return (await res.text()) as unknown as T;
}

export async function fetchProtectedBlobUrl(url: string): Promise<{ blobUrl: string; contentType: string }> {
  const res = await authFetch(url);
  if (!res.ok) {
    throw new ApiError(`Unable to load protected file (${res.status})`, res.status);
  }
  const blob = await res.blob();
  return {
    blobUrl: URL.createObjectURL(blob),
    contentType: res.headers.get('content-type') ?? blob.type ?? 'application/octet-stream',
  };
}

export function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}
