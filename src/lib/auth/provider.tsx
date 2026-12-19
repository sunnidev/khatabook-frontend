'use client';

import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apiClient, type MeProfile } from '@/lib/api/client';
import { ApiError, StaleSessionError } from '@/lib/api/errors';
import { authRefreshCoordinator } from '@/lib/api/refresh-lock';
import { clearPrivateCaches } from '@/lib/query/client';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated' | 'unavailable';

export interface AuthContextValue {
  readonly status: AuthStatus;
  readonly user: MeProfile | null;
  readonly sessionExpired: boolean;
  readonly dismissSessionExpired: () => void;
  readonly revalidate: () => Promise<MeProfile | null>;
  readonly login: (email: string, password: string) => Promise<MeProfile>;
  readonly logout: () => Promise<void>;
  readonly logoutAll: () => Promise<void>;
  readonly changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  readonly revokeSession: (sessionId: string, isCurrent: boolean) => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { readonly children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = React.useState<AuthStatus>('loading');
  const [user, setUser] = React.useState<MeProfile | null>(null);
  const [sessionExpired, setSessionExpired] = React.useState(false);
  const hadSessionRef = React.useRef(false);

  const revalidate = React.useCallback(async (): Promise<MeProfile | null> => {
    try {
      const res = await apiClient.getMe();
      hadSessionRef.current = true;
      setUser(res.data);
      setStatus('authenticated');
      setSessionExpired(false);
      return res.data;
    } catch (err) {
      if (err instanceof StaleSessionError) {
        return null;
      }
      if (err instanceof ApiError) {
        if (err.isUnauthorized || err.isForbidden) {
          const wasAuthenticated = hadSessionRef.current;
          hadSessionRef.current = false;
          await clearPrivateCaches(queryClient);
          setUser(null);
          setStatus('unauthenticated');
          if (wasAuthenticated) setSessionExpired(true);
          return null;
        }
        if (err.isUnavailable) {
          setStatus('unavailable');
          return null;
        }
      }
      setStatus('unavailable');
      return null;
    }
  }, [queryClient]);

  React.useEffect(() => {
    let cancelled = false;
    apiClient
      .getMe()
      .then((res) => {
        if (cancelled) return;
        hadSessionRef.current = true;
        setUser(res.data);
        setStatus('authenticated');
        setSessionExpired(false);
      })
      .catch(async (err: unknown) => {
        if (cancelled || err instanceof StaleSessionError) return;
        if (err instanceof ApiError && (err.isUnauthorized || err.isForbidden)) {
          const wasAuthenticated = hadSessionRef.current;
          hadSessionRef.current = false;
          await clearPrivateCaches(queryClient);
          if (cancelled) return;
          setUser(null);
          setStatus('unauthenticated');
          if (wasAuthenticated) setSessionExpired(true);
          return;
        }
        setStatus('unavailable');
      });
    return () => {
      cancelled = true;
    };
  }, [queryClient]);

  React.useEffect(() => {
    return authRefreshCoordinator.startListening((event) => {
      if (event.type === 'SESSION_ENDED') {
        const wasAuth = hadSessionRef.current;
        hadSessionRef.current = false;
        void clearPrivateCaches(queryClient);
        setUser(null);
        setStatus('unauthenticated');
        if (wasAuth && event.reason === 'REVOKED') {
          setSessionExpired(true);
        }
      } else if (event.type === 'SESSION_STARTED' || event.type === 'SESSION_REFRESHED') {
        // Never trust BroadcastChannel messages as proof of auth — always revalidate via /me (§19)
        void revalidate();
      }
    });
  }, [queryClient, revalidate]);

  const login = React.useCallback(
    async (email: string, password: string): Promise<MeProfile> => {
      await clearPrivateCaches(queryClient);
      const profile = await apiClient.login({ email, password });
      hadSessionRef.current = true;
      setUser(profile);
      setStatus('authenticated');
      setSessionExpired(false);
      return profile;
    },
    [queryClient],
  );

  const logout = React.useCallback(async (): Promise<void> => {
    hadSessionRef.current = false;
    try {
      await apiClient.logout();
    } finally {
      await clearPrivateCaches(queryClient);
      setUser(null);
      setStatus('unauthenticated');
      setSessionExpired(false);
    }
  }, [queryClient]);

  const logoutAll = React.useCallback(async (): Promise<void> => {
    await apiClient.logoutAll();
    hadSessionRef.current = false;
    await clearPrivateCaches(queryClient);
    setUser(null);
    setStatus('unauthenticated');
    setSessionExpired(false);
  }, [queryClient]);

  const changePassword = React.useCallback(
    async (currentPassword: string, newPassword: string): Promise<void> => {
      await apiClient.changePassword({ currentPassword, newPassword });
      hadSessionRef.current = false;
      await clearPrivateCaches(queryClient);
      setUser(null);
      setStatus('unauthenticated');
      setSessionExpired(false);
    },
    [queryClient],
  );

  const revokeSession = React.useCallback(
    async (sessionId: string, isCurrent: boolean): Promise<void> => {
      await apiClient.revokeSession(sessionId, isCurrent);
      if (isCurrent) {
        hadSessionRef.current = false;
        await clearPrivateCaches(queryClient);
        setUser(null);
        setStatus('unauthenticated');
        setSessionExpired(false);
      }
    },
    [queryClient],
  );

  const dismissSessionExpired = React.useCallback(() => setSessionExpired(false), []);

  const value = React.useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      sessionExpired,
      dismissSessionExpired,
      revalidate,
      login,
      logout,
      logoutAll,
      changePassword,
      revokeSession,
    }),
    [
      status,
      user,
      sessionExpired,
      dismissSessionExpired,
      revalidate,
      login,
      logout,
      logoutAll,
      changePassword,
      revokeSession,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
