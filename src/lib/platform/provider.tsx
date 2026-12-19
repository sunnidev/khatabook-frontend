'use client';
import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  type ReactNode,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { makeQueryClient } from '@/lib/query/client';
import { makePlatformClient, type Profile, type ReadRoute, type Params } from './client';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api/errors';

type Client = ReturnType<typeof makePlatformClient>;
type State = {
  client: Client;
  profile: Profile | null;
  accept: (p: Profile) => void;
  end: () => void;
  can: (permission: string) => boolean;
};
const Context = createContext<State | null>(null);
export function usePlatform() {
  const value = useContext(Context);
  if (!value) throw Error('Platform context required');
  return value;
}
export function useResource<R extends ReadRoute>(path: R, params: Params = {}, enabled = true) {
  const { client, profile } = usePlatform();
  return useQuery({
    queryKey: ['platform', profile?.sessionId, path, params],
    queryFn: () => client.read(path, params),
    enabled: !!profile && enabled,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
}
export function errorKey(error: unknown) {
  if (error instanceof ApiError)
    return (
      (
        {
          400: 'bad',
          401: 'invalid',
          403: 'denied',
          404: 'none',
          409: 'conflict',
          429: 'slow',
        } as Record<number, string>
      )[error.status] ?? 'unknown'
    );
  return 'unknown';
}
export function PlatformProvider({ children }: { children: ReactNode }) {
  const path = usePathname(),
    router = useRouter(),
    login = path === '/platform/login';
  const t = useTranslations('operator');
  const [cache] = useState(makeQueryClient);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [failed, setFailed] = useState(false);
  const channel = useRef<BroadcastChannel | null>(null);
  const reset = useCallback(() => {
    cache.clear();
    setProfile(null);
    if (!login) router.replace('/platform/login');
  }, [cache, router, login]);
  const [client] = useState(() =>
    makePlatformClient(() => {
      cache.clear();
      setProfile(null);
      router.replace('/platform/login');
    }),
  );
  const end = useCallback(() => {
    client.clear();
    reset();
    channel.current?.postMessage('ended');
  }, [client, reset]);
  useEffect(() => {
    const ch =
      typeof BroadcastChannel === 'undefined'
        ? null
        : new BroadcastChannel('khataflow:platform-auth');
    channel.current = ch;
    if (ch)
      ch.onmessage = () => {
        client.clear();
        reset();
      };
    return () => {
      ch?.close();
      channel.current = null;
    };
  }, [client, reset]);
  useEffect(() => {
    if (login) return;
    let active = true;
    const check = () => {
      void client
        .me()
        .then((p) => {
          if (active) {
            setFailed(false);
            setProfile(p);
          }
        })
        .catch(() => {
          if (active) setFailed(true);
        });
    };
    check();
    window.addEventListener('focus', check);
    return () => {
      active = false;
      window.removeEventListener('focus', check);
    };
  }, [client, path, login]);
  function accept(p: Profile) {
    cache.clear();
    setProfile(p);
    setFailed(false);
    channel.current?.postMessage('changed');
    router.replace(
      p.permissions.includes('platform.analytics.read')
        ? '/platform'
        : p.permissions.includes('platform.announcements.read')
          ? '/platform/announcements'
          : '/platform',
    );
  }
  if (!login && (failed || !profile))
    return (
      <main className="grid min-h-dvh place-content-center gap-4">
        <p role="status">{t(failed ? 'error' : 'loading')}</p>
        {failed && <Button onClick={() => location.reload()}>{t('retry')}</Button>}
      </main>
    );
  return (
    <QueryClientProvider client={cache}>
      <Context.Provider
        value={{
          client,
          profile,
          accept,
          end,
          can: (code) => !!profile?.permissions.includes('platform.' + code),
        }}
      >
        {children}
      </Context.Provider>
    </QueryClientProvider>
  );
}
