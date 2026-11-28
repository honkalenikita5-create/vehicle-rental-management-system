import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  apiFetch,
  clearAuthSession,
  registerSessionRestorer,
  setSessionUser,
  setUnauthorizedHandler,
  syncAuthSession,
  trackSessionRestore,
} from '../lib/api.ts';
import type { UserPublic } from '../shared/types.ts';

interface AuthContextValue {
  user: UserPublic | null;
  loading: boolean;
  setUser: (user: UserPublic | null) => void;
  setSession: (user: UserPublic | null, token?: string | null) => void;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<UserPublic | null>(null);
  const [loading, setLoading] = useState(true);
  const activeRefreshRef = useRef<Promise<void> | null>(null);

  const setUser = useCallback((nextUser: UserPublic | null) => {
    setSessionUser(nextUser);
    setUserState(nextUser);
  }, []);

  const setSession = useCallback((nextUser: UserPublic | null, token?: string | null) => {
    syncAuthSession({ user: nextUser, token });
    setUserState(nextUser);
  }, []);

  const refreshUser = useCallback(async () => {
    if (activeRefreshRef.current) {
      return activeRefreshRef.current;
    }

    const promise = (async () => {
      try {
        const data = await apiFetch<{ user: UserPublic | null; token?: string | null }>('/api/auth/me', {
          cache: 'no-store',
        });
        if (data.user) {
          syncAuthSession({ user: data.user, token: data.token });
          setUserState(data.user);
        } else {
          clearAuthSession();
          setUserState(null);
        }
      } catch {
        clearAuthSession();
        setUserState(null);
      } finally {
        setLoading(false);
        activeRefreshRef.current = null;
      }
    })();

    activeRefreshRef.current = promise;
    return trackSessionRestore(promise);
  }, []);

  useLayoutEffect(() => {
    setUnauthorizedHandler(() => {
      clearAuthSession();
      setUserState(null);
    });
    registerSessionRestorer(refreshUser);
    void refreshUser();
    return () => {
      setUnauthorizedHandler(null);
      registerSessionRestorer(null);
    };
  }, [refreshUser]);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session state even if server logout call fails transiently
    } finally {
      clearAuthSession();
      setUserState(null);
    }
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, setUser, setSession, refreshUser, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
