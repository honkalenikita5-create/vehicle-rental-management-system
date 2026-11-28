export interface AuthSessionUser {
  id: string;
  role: 'CUSTOMER' | 'ADMIN';
  email?: string;
  fullName?: string;
}

export interface AuthSessionSnapshot {
  user: AuthSessionUser | null;
  token: string | null;
  isRestoring: boolean;
}

type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

let authToken: string | null = null;
let sessionUser: AuthSessionUser | null = null;
let unauthorizedHandler: (() => void) | null = null;
let sessionRestorer: (() => Promise<void>) | null = null;
let inFlightRestore: Promise<void> | null = null;
let fetchImpl: FetchLike | null = null;

function getFetch(): FetchLike {
  if (fetchImpl) return fetchImpl;
  return globalThis.fetch.bind(globalThis);
}

/**
 * Allows deterministic fetch injection in unit tests without mutating globals.
 */
export function setAuthFetchImpl(customFetch: FetchLike | null): void {
  fetchImpl = customFetch;
}

function normalizeToken(token: string | null | undefined): string | null {
  if (typeof token !== 'string') return null;
  const trimmed = token.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function extractPathname(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed.split(/[?#]/)[0] ?? trimmed;
  }
  try {
    const parsed = new URL(trimmed, 'http://localhost');
    return parsed.pathname;
  } catch {
    return trimmed;
  }
}

export function isSameOriginApiRequest(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/api/') || trimmed === '/api') {
    return true;
  }
  if (trimmed.startsWith('//')) {
    return false;
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    try {
      const parsed = new URL(trimmed, window.location.origin);
      return parsed.origin === window.location.origin && parsed.pathname.startsWith('/api/');
    } catch {
      return false;
    }
  }
  return false;
}

export function isAuthEndpoint(url: string): boolean {
  const path = extractPathname(url);
  return (
    path.startsWith('/api/auth/login') ||
    path.startsWith('/api/auth/register') ||
    path.startsWith('/api/auth/bootstrap-admin') ||
    path.startsWith('/api/auth/me') ||
    path.startsWith('/api/auth/logout') ||
    path.startsWith('/api/auth/forgot-password') ||
    path.startsWith('/api/auth/admin-status')
  );
}

export function setAuthToken(token: string | null): void {
  authToken = normalizeToken(token);
}

export function getAuthToken(): string | null {
  return authToken;
}

export function setSessionUser(user: AuthSessionUser | null): void {
  sessionUser = user
    ? { id: user.id, role: user.role, email: user.email, fullName: user.fullName }
    : null;
}

export function getSessionUser(): AuthSessionUser | null {
  return sessionUser;
}

export function syncAuthSession(next: {
  user: AuthSessionUser | null;
  token?: string | null;
}): void {
  if (!next.user) {
    sessionUser = null;
    authToken = null;
    return;
  }
  setSessionUser(next.user);
  if (next.token !== undefined) {
    setAuthToken(next.token);
  }
}

export function clearAuthSession(): void {
  authToken = null;
  sessionUser = null;
}

export function getAuthSessionSnapshot(): AuthSessionSnapshot {
  return {
    user: sessionUser,
    token: authToken,
    isRestoring: inFlightRestore !== null,
  };
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export function registerSessionRestorer(restorer: (() => Promise<void>) | null): void {
  sessionRestorer = restorer;
}

export function trackSessionRestore<T>(promise: Promise<T>): Promise<T> {
  const tracked = promise.then(
    () => undefined,
    () => undefined,
  );
  inFlightRestore = tracked;
  void tracked.finally(() => {
    if (inFlightRestore === tracked) {
      inFlightRestore = null;
    }
  });
  return promise;
}

export function handleUnauthorizedResponse(url: string): void {
  if (!isAuthEndpoint(url)) {
    clearAuthSession();
    unauthorizedHandler?.();
  }
}

/**
 * Ensures any active session restoration finishes and reconciles mismatched
 * client state (user present without bearer token) before sending a non-auth API request.
 */
export async function verifyAndPrepareSession(url: string): Promise<AuthSessionSnapshot> {
  if (!isSameOriginApiRequest(url) || isAuthEndpoint(url)) {
    return getAuthSessionSnapshot();
  }

  if (inFlightRestore) {
    await inFlightRestore;
  }

  if (sessionUser && !authToken && sessionRestorer) {
    await trackSessionRestore(sessionRestorer());
  }

  return getAuthSessionSnapshot();
}

export function buildAuthenticatedHeaders(url: string, existing?: HeadersInit): Headers {
  const headers = new Headers(existing);
  if (!isSameOriginApiRequest(url)) {
    return headers;
  }
  if (authToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  if (!headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'PRUVO-App');
  }
  return headers;
}

/**
 * Legacy-compatible header builder for same-origin PRUVO API calls.
 */
export function buildAuthHeaders(existing?: HeadersInit): Headers {
  return buildAuthenticatedHeaders('/api/', existing);
}

/**
 * Centralized authenticated fetch utility:
 * 1. Verifies/waits for active session state before issuing non-auth API requests.
 * 2. Attaches `Authorization: Bearer <token>`, `X-Requested-With`, and `credentials: 'include'`
 *    strictly on same-origin `/api/*` requests.
 * 3. Reconciles client session state immediately if the backend responds with 401.
 */
export async function authFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const sameOriginApi = isSameOriginApiRequest(url);
  if (sameOriginApi) {
    await verifyAndPrepareSession(url);
  }

  const headers = buildAuthenticatedHeaders(url, options.headers);
  const credentials = options.credentials ?? (sameOriginApi ? 'include' : 'omit');

  const res = await getFetch()(url, {
    ...options,
    headers,
    credentials,
  });

  if (sameOriginApi && res.status === 401) {
    handleUnauthorizedResponse(url);
  }

  return res;
}

/**
 * Centralized authenticated XHR JSON POST utility (used where upload progress events are needed).
 */
export async function authXhrPost<T>(
  url: string,
  payload: Record<string, unknown>,
  onProgress?: (pct: number) => void,
): Promise<T> {
  const sameOriginApi = isSameOriginApiRequest(url);
  if (sameOriginApi) {
    await verifyAndPrepareSession(url);
  }

  const headers = buildAuthenticatedHeaders(url, { 'Content-Type': 'application/json' });

  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.withCredentials = sameOriginApi;

    headers.forEach((value, key) => {
      xhr.setRequestHeader(key, value);
    });

    xhr.upload.onprogress = (evt) => {
      if (onProgress && evt.lengthComputable && evt.total > 0) {
        onProgress(Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
      }
    };

    xhr.onload = () => {
      if (sameOriginApi && xhr.status === 401) {
        handleUnauthorizedResponse(url);
      }
      try {
        const parsed = JSON.parse(xhr.responseText || '{}') as Record<string, unknown>;
        if (xhr.status >= 200 && xhr.status < 300) {
          onProgress?.(100);
          resolve(parsed as unknown as T);
        } else {
          reject(new Error(String(parsed.error ?? `Upload failed (${xhr.status})`)));
        }
      } catch {
        reject(new Error(`Upload failed (${xhr.status})`));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading document.'));
    xhr.send(JSON.stringify(payload));
  });
}
