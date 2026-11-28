import test from 'node:test';
import assert from 'node:assert/strict';
import {
  authFetch,
  clearAuthSession,
  getAuthSessionSnapshot,
  getAuthToken,
  getSessionUser,
  registerSessionRestorer,
  setAuthFetchImpl,
  setAuthToken,
  setUnauthorizedHandler,
  syncAuthSession,
  trackSessionRestore,
} from './authFetch';

function resetState() {
  clearAuthSession();
  setUnauthorizedHandler(null);
  registerSessionRestorer(null);
  setAuthFetchImpl(null);
}

test('authFetch attaches Bearer token, X-Requested-With, and credentials on same-origin /api requests', async () => {
  resetState();
  syncAuthSession({
    user: { id: 'usr-1', role: 'CUSTOMER', email: 'test@pruvo.in' },
    token: 'tok-abc-123',
  });

  let capturedUrl = '';
  let capturedInit: RequestInit | undefined;

  setAuthFetchImpl(async (input, init) => {
    capturedUrl = String(input);
    capturedInit = init;
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });

  const res = await authFetch('/api/customer/dashboard');
  assert.equal(res.status, 200);
  assert.equal(capturedUrl, '/api/customer/dashboard');
  assert.equal(capturedInit?.credentials, 'include');

  const headers = new Headers(capturedInit?.headers);
  assert.equal(headers.get('Authorization'), 'Bearer tok-abc-123');
  assert.equal(headers.get('X-Requested-With'), 'PRUVO-App');
  resetState();
});

test('authFetch never leaks Bearer token or credentials to external cross-origin URLs', async () => {
  resetState();
  syncAuthSession({
    user: { id: 'usr-1', role: 'CUSTOMER' },
    token: 'secret-jwt-token',
  });

  const calls: Array<{ url: string; auth: string | null; credentials: RequestCredentials | undefined }> = [];
  setAuthFetchImpl(async (input, init) => {
    const headers = new Headers(init?.headers);
    calls.push({
      url: String(input),
      auth: headers.get('Authorization'),
      credentials: init?.credentials,
    });
    return new Response('ok', { status: 200 });
  });

  await authFetch('https://maps.googleapis.com/maps/api/js');
  await authFetch('//third-party.example.com/api/data');

  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.equal(call.auth, null);
    assert.equal(call.credentials, 'omit');
  }
  resetState();
});

test('authFetch waits for an active in-flight session restoration before calling protected endpoints', async () => {
  resetState();

  let resolveRestore!: () => void;
  const restorePromise = new Promise<void>((resolve) => {
    resolveRestore = resolve;
  });
  trackSessionRestore(restorePromise);

  const observedAuthHeaders: Array<string | null> = [];
  setAuthFetchImpl(async (_input, init) => {
    const headers = new Headers(init?.headers);
    observedAuthHeaders.push(headers.get('Authorization'));
    return new Response(JSON.stringify({ bookings: [] }), { status: 200 });
  });

  const requestPromise = authFetch('/api/bookings');
  assert.equal(observedAuthHeaders.length, 0, 'Protected fetch must wait for in-flight restore');

  syncAuthSession({
    user: { id: 'usr-restored', role: 'CUSTOMER' },
    token: 'restored-token-999',
  });
  resolveRestore();

  const res = await requestPromise;
  assert.equal(res.status, 200);
  assert.deepEqual(observedAuthHeaders, ['Bearer restored-token-999']);
  resetState();
});

test('authFetch detects missing token when sessionUser is set and restores session before dispatching', async () => {
  resetState();
  syncAuthSession({
    user: { id: 'usr-2', role: 'CUSTOMER' },
    token: null,
  });

  let restoreCalls = 0;
  registerSessionRestorer(async () => {
    restoreCalls += 1;
    setAuthToken('rehydrated-token-456');
  });

  let sentAuth: string | null = null;
  setAuthFetchImpl(async (_input, init) => {
    sentAuth = new Headers(init?.headers).get('Authorization');
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  });

  await authFetch('/api/customer/kyc');
  assert.equal(restoreCalls, 1);
  assert.equal(sentAuth, 'Bearer rehydrated-token-456');
  assert.equal(getAuthSessionSnapshot().isRestoring, false);
  resetState();
});

test('authFetch clears session state and triggers unauthorizedHandler on 401 from protected endpoints, but not on /api/auth/login', async () => {
  resetState();
  syncAuthSession({
    user: { id: 'usr-3', role: 'CUSTOMER' },
    token: 'expired-token',
  });

  let unauthorizedCount = 0;
  setUnauthorizedHandler(() => {
    unauthorizedCount += 1;
  });

  setAuthFetchImpl(async (input) => {
    const url = String(input);
    if (url.startsWith('/api/auth/login')) {
      return new Response(JSON.stringify({ error: 'Invalid credentials' }), { status: 401 });
    }
    return new Response(JSON.stringify({ error: 'Authentication required' }), { status: 401 });
  });

  // Login failure should NOT invoke protected-session unauthorized handler
  await authFetch('/api/auth/login', { method: 'POST' });
  assert.equal(unauthorizedCount, 0);
  assert.equal(getAuthToken(), 'expired-token');

  // Protected endpoint 401 MUST clear token + user and notify handler
  await authFetch('/api/customer/dashboard');
  assert.equal(unauthorizedCount, 1);
  assert.equal(getAuthToken(), null);
  assert.equal(getSessionUser(), null);
  resetState();
});
