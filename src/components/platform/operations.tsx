'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useResource, usePlatform } from '@/lib/platform/provider';
import type { Result, Params } from '@/lib/platform/client';
import { usePages } from './directory';
import {
  Block,
  Table,
  Confirm,
  Tag,
  Data,
  Pager,
  Field,
  textOf,
  stamp,
  selectStyle,
} from './widgets';
export function Audit() {
  const t = useTranslations('operator'),
    { page, set, size } = usePages();
  const [filters, filter] = useState<Params>({});
  const query = useResource('audit', { page, size, ...filters });
  return (
    <Block title={t('activity')}>
      <form
        className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const date = (name: string) =>
            textOf(f, name) ? new Date(textOf(f, name) + 'Z').toISOString() : undefined;
          filter({
            actor: textOf(f, 'actor'),
            action: textOf(f, 'action'),
            target: textOf(f, 'target'),
            outcome: textOf(f, 'outcome'),
            from: date('from'),
            to: date('to'),
          });
          set(1);
        }}
      >
        {['action', 'actor', 'target'].map((x) => (
          <Field key={x} caption={t(x)}>
            <Input
              name={x}
              maxLength={80}
              pattern={x === 'action' ? undefined : '[0-9A-Fa-f\\-]{36}'}
            />
          </Field>
        ))}
        <Field caption={t('outcome')}>
          <select className={selectStyle} name="outcome">
            <option value="">{t('all')}</option>
            <option value="ALLOWED">{t('allowed')}</option>
            <option value="DENIED">{t('denied')}</option>
          </select>
        </Field>
        {['from', 'to'].map((x) => (
          <Field key={x} caption={t(x)}>
            <Input type="datetime-local" name={x} />
          </Field>
        ))}
        <Button className="self-end" type="submit">
          {t('filter')}
        </Button>
      </form>
      <Data query={query}>
        {(r) => (
          <>
            <Table
              columns={[t('time'), t('action'), t('outcome'), t('details')]}
              rows={r.items.map((e) => [
                stamp(e.occurredAt),
                e.action,
                <Tag key={e.id} value={e.outcome} />,
                <details key={e.id} className="min-w-36">
                  <summary className="cursor-pointer text-primary underline">{e.resource}</summary>
                  <dl className="mt-2 grid gap-1 text-xs">
                    {[
                      [t('actor'), e.actorId],
                      [t('target'), e.resourceId],
                      [t('request'), e.requestId],
                      [t('reason'), e.reason],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <dt className="text-muted">{label}</dt>
                        <dd className="break-all">{value ?? '—'}</dd>
                      </div>
                    ))}
                  </dl>
                </details>,
              ])}
            />
            <Pager page={page} more={r.more} go={set} />
          </>
        )}
      </Data>
    </Block>
  );
}

export function Announcements() {
  const t = useTranslations('operator'),
    { profile, client, can } = usePlatform(),
    { page, set, size } = usePages();
  const [status, filter] = useState('');
  const query = useResource('announcements', { page, size, status });
  const [draft, preview] = useState<{ title: string; body: string; audience: 'ALL' | 'OWNERS' }>();
  const [selected, select] = useState<Result<'announcements'>['items'][number]>();
  return (
    <>
      {can('announcements.create') && (
        <Block title={t('newDraft')}>
          <form
            className="grid gap-4 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              preview({
                title: textOf(f, 'title'),
                body: textOf(f, 'body'),
                audience: f.get('audience') === 'OWNERS' ? 'OWNERS' : 'ALL',
              });
            }}
          >
            <Field caption={t('title')}>
              <Input name="title" maxLength={120} required />
            </Field>
            <Field caption={t('audience')}>
              <select name="audience" className={selectStyle}>
                <option value="ALL">{t('all')}</option>
                <option value="OWNERS">{t('owners')}</option>
              </select>
            </Field>
            <div className="sm:col-span-2">
              <Field caption={t('body')}>
                <Textarea required name="body" maxLength={2000} />
              </Field>
            </div>
            <div>
              <Button type="submit">{t('preview')}</Button>
            </div>
          </form>
          {draft && (
            <Confirm
              title={t('saveDraft')}
              description={t('second')}
              reason={false}
              sensitive={false}
              close={() => preview(undefined)}
              act={(_, key) => client.write('post', 'announcements', draft, undefined, key)}
            >
              <h3>
                {draft.title} · {t(draft.audience.toLowerCase())}
              </h3>
              <p className="whitespace-pre-wrap break-words">{draft.body}</p>
            </Confirm>
          )}
        </Block>
      )}
      <Block
        title={t('announcements')}
        action={
          <select
            aria-label={t('status')}
            className={selectStyle}
            value={status}
            onChange={(e) => {
              filter(e.target.value);
              set(1);
            }}
          >
            <option value="">{t('all')}</option>
            <option value="DRAFT">{t('draft')}</option>
            <option value="PUBLISHED">{t('published')}</option>
          </select>
        }
      >
        <Data query={query}>
          {(r) => (
            <>
              {!r.items.length && <p className="text-sm text-muted">{t('none')}</p>}
              {r.items.map((x) => (
                <article key={x.id} className="space-y-3 border-t border-border pt-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <h3 className="font-semibold">{x.title}</h3>
                    <Tag value={x.publishedAt ? 'PUBLISHED' : 'DRAFT'} />
                    <span className="text-sm text-muted">{t(x.audience.toLowerCase())}</span>
                  </div>
                  <p className="whitespace-pre-wrap">{x.body}</p>
                  {x.publishedAt ? (
                    <time className="text-sm text-muted">{stamp(x.publishedAt)}</time>
                  ) : x.authorId === profile?.id ? (
                    <p className="text-sm text-muted">{t('second')}</p>
                  ) : (
                    can('announcements.approve') && (
                      <Button onClick={() => select(x)}>{t('publish')}</Button>
                    )
                  )}
                </article>
              ))}
              <Pager page={page} more={r.more} go={set} />
            </>
          )}
        </Data>
        {selected && (
          <Confirm
            title={t('publish')}
            description={t('delivery')}
            reason={false}
            close={() => select(undefined)}
            act={(_, key) =>
              client.write('post', 'announcements/{id}/publish', {}, selected.id, key)
            }
          >
            <h3>
              {selected.title} · {t(selected.audience.toLowerCase())}
            </h3>
            <p>{selected.body}</p>
          </Confirm>
        )}
      </Block>
    </>
  );
}
export function Settings() {
  const t = useTranslations('operator'),
    { client, can } = usePlatform(),
    query = useResource('settings');
  const [next, propose] = useState<Result<'settings'>>();
  return (
    <Data query={query}>
      {(r) => (
        <Block
          title={t('settings')}
          action={
            <span className="text-sm">
              {t('version')} {r.version}
            </span>
          }
        >
          <form
            key={r.version}
            className="grid max-w-xl gap-5"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              propose({
                version: r.version,
                pageSize: Number(f.get('pageSize')),
                months: Number(f.get('months')),
              });
            }}
          >
            {(['pageSize', 'months'] as const).map((k) => (
              <Field key={k} caption={t(k)}>
                <select
                  className={selectStyle}
                  name={k}
                  disabled={!can('settings.manage')}
                  defaultValue={r[k]}
                >
                  {(k === 'months' ? [3, 6, 12] : [10, 25, 50]).map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </Field>
            ))}
            {can('settings.manage') && (
              <div>
                <Button type="submit">{t('review')}</Button>
              </div>
            )}
          </form>
          {next && (
            <Confirm
              title={t('save')}
              description={t('version') + ' ' + next.version}
              close={() => propose(undefined)}
              act={(form) =>
                client.write('patch', 'settings', { ...next, reason: textOf(form, 'reason') })
              }
            >
              <Table
                columns={[t('settings'), t('existing'), t('proposed')]}
                rows={[
                  [t('pageSize'), r.pageSize, next.pageSize],
                  [t('months'), r.months, next.months],
                ]}
              />
            </Confirm>
          )}
        </Block>
      )}
    </Data>
  );
}
