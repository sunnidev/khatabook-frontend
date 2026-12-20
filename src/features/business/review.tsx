'use client';
import { createContext, useContext, useState, useRef, useEffect, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { apiClient } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';
import { resolveIdempotentIntent } from '@/lib/api/idempotency';
import { useAuth } from '@/lib/auth/provider';
import { useTenant } from '@/lib/tenant/provider';
import { endpoint, scope, type Change } from './api';
import { useBook, Problem, Button, Minor, bar } from './ui';

type Review = (change: Change, title: string, summary: string, done?: (id: string) => void) => void;
const Context = createContext<Review | null>(null);
export function useReview() {
  return useContext(Context)!;
}
type Pending = {
  request: Change;
  title: string;
  summary: string;
  done?: (id: string) => void;
  key?: string;
};
export function BusinessBoundary({ children }: { children: ReactNode }) {
  const { user } = useAuth(),
    { tenantId, permissions } = useTenant();
  return (
    <ReviewProvider key={JSON.stringify(scope(tenantId, user?.userId ?? '', permissions))}>
      {children}
    </ReviewProvider>
  );
}
function ReviewProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth(),
    { tenantId, permissions, business, t, dirty } = useBook();
  const { hasUnsavedChanges, invalidateContext } = useTenant();
  const client = useQueryClient();
  const [pending, set] = useState<Pending>();
  const [busy, working] = useState(false),
    [unknown, uncertain] = useState(false),
    [checked, check] = useState(false);
  const [error, fail] = useState<unknown>();
  const lock = useRef(false),
    alive = useRef(false);
  const prefix = scope(tenantId, user?.userId ?? '', permissions);
  const signature = prefix[4],
    userId = prefix[2];
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      client.removeQueries({ queryKey: ['tenant', tenantId, userId, 'business', signature] });
      client.removeQueries({
        queryKey: ['tenant', tenantId, userId, 'dashboard'],
        type: 'inactive',
      });
    };
  }, [client, tenantId, userId, signature]);
  const warn = t('Discard unsaved changes?', 'غیر محفوظ تبدیلیاں چھوڑ دیں؟');
  useEffect(() => {
    if (!pending && !hasUnsavedChanges) return;
    function unload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    function navigate(e: Event) {
      if (e.cancelable && (pending || !window.confirm(warn))) e.preventDefault();
    }
    const navigation = (window as Window & { navigation?: EventTarget }).navigation;
    navigation?.addEventListener('navigate', navigate);
    window.addEventListener('beforeunload', unload);
    return () => {
      navigation?.removeEventListener('navigate', navigate);
      window.removeEventListener('beforeunload', unload);
    };
  }, [pending, hasUnsavedChanges, warn]);
  const review: Review = (request, title, summary, done) => {
    if (lock.current || pending) return;
    set({
      request: structuredClone(request),
      title,
      summary,
      done,
      key: request.operation ? resolveIdempotentIntent(null, request).key : undefined,
    });
    uncertain(false);
    fail(null);
    check(false);
  };
  async function refresh() {
    await client.invalidateQueries({ queryKey: prefix });
    await invalidateContext();
  }
  async function submit(lookup = false) {
    if (!pending || lock.current) return;
    lock.current = true;
    working(true);
    fail(null);
    const { request: r, key, done } = pending;
    let resource = '',
      replayed = false;
    try {
      if (lookup && key && r.operation) {
        const result = await apiClient.lookupOperationOutcome(tenantId, r.operation, key);
        if (result.status !== 'COMPLETED') {
          check(true);
          return;
        }
        resource = result.resourceId;
        replayed = true;
      } else {
        const result = await apiClient.request<{ data: { id?: string } }>(
          endpoint(tenantId, r.path, r.id, r.filters),
          { method: r.method, body: r.body, idempotencyKey: key, allowRefreshRetry: true },
        );
        resource = result.data.data.id ?? r.id;
        replayed = result.idempotencyReplayed;
      }
    } catch (e) {
      if (!alive.current) return;
      fail(e);
      const ambiguous =
        !(e instanceof ApiError) ||
        e.status >= 500 ||
        e.status === 0 ||
        e.isTimeout ||
        e.isNetworkError;
      if (ambiguous && key) {
        uncertain(true);
        check(false);
        return;
      }
      if (ambiguous || (e instanceof ApiError && [403, 404, 409, 422].includes(e.status)))
        await refresh();
      return;
    } finally {
      lock.current = false;
      working(false);
    }
    if (!alive.current) return;
    lock.current = true;
    working(true);
    await refresh();
    if (!alive.current) return;
    dirty(false);
    lock.current = false;
    working(false);
    set(undefined);
    toast.success(
      replayed
        ? t('Confirmed existing submission', 'پہلے سے محفوظ درخواست کی تصدیق ہوئی')
        : t('Saved', 'محفوظ ہو گیا'),
    );
    if (done)
      window.setTimeout(() => {
        if (alive.current) done(resource);
      }, 0);
  }
  const dismiss = () => {
    if (!busy && !unknown) set(undefined);
  };
  return (
    <Context.Provider value={review}>
      <div
        onChangeCapture={(e) => {
          if ((e.target as HTMLElement).closest('form')) dirty(true);
        }}
      >
        {children}
      </div>
      <Dialog
        open={!!pending}
        onOpenChange={(open) => {
          if (!open) dismiss();
        }}
      >
        {pending && (
          <DialogContent
            closeLabel={t('Close', 'بند کریں')}
            className={busy || unknown ? '[&>button.absolute]:hidden' : ''}
          >
            <DialogTitle className="pe-9">{pending.title}</DialogTitle>
            <DialogDescription className="whitespace-pre-line wrap-anywhere">
              {business.name} · PKR{'\n'}
              <bdi>{pending.summary}</bdi>
            </DialogDescription>
            {error != null && <Problem error={error} />}
            {unknown ? (
              <>
                <p role="alert">
                  {t(
                    'Outcome unknown. A missing record may still commit. Check before retrying.',
                    'نتیجہ نامعلوم۔ اندراج ابھی مکمل ہو سکتا ہے۔ دوبارہ کوشش سے پہلے جانچیں۔',
                  )}
                </p>
                <bdi className="text-xs wrap-anywhere">
                  {pending.request.operation} · {pending.key}
                </bdi>
                <div className={bar}>
                  <Button disabled={busy} onClick={() => void submit(true)}>
                    {t('Check outcome', 'نتیجہ دیکھیں')}
                  </Button>
                  {checked && (
                    <Minor disabled={busy} onClick={() => void submit()}>
                      {t('Retry unchanged', 'وہی درخواست دوبارہ بھیجیں')}
                    </Minor>
                  )}
                </div>
              </>
            ) : (
              <div className={bar}>
                <Minor disabled={busy} onClick={dismiss}>
                  {t('Back', 'واپس')}
                </Minor>
                <Button disabled={busy || error != null} onClick={() => void submit()}>
                  {busy ? t('Saving…', 'محفوظ ہو رہا ہے…') : t('Confirm', 'تصدیق')}
                </Button>
              </div>
            )}
          </DialogContent>
        )}
      </Dialog>
    </Context.Provider>
  );
}
