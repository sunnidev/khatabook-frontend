'use client';
import { useState } from 'react';
import { useTenant } from '@/lib/tenant/provider';
import { ACTIVE_TENANT_PERMISSIONS } from '@/lib/permissions/catalog';
import { change, useRead, type Data } from './api';
import { useReview } from './review';
import {
  Page,
  Panel,
  Table,
  FiltersBar,
  Field,
  Button,
  Minor,
  Select,
  Pager,
  Tag,
  Read,
  Denied,
  grid,
  bar,
  useBook,
  useList,
} from './ui';

type Role = Data<'roles'>[number];
// D-029 protects this target in the API. Caller authority always comes from API-015.
const protectedTarget = (r: { name: string }) => r.name.trim().toLowerCase() === 'business owner';
const toggle = (codes: string[], code: string) =>
  codes.includes(code) ? codes.filter((c) => c !== code) : [...codes, code];
function RoleForm({ item, close }: { item?: Role; close: () => void }) {
  const { can, t } = useBook(),
    review = useReview(),
    q = useRead('permissions');
  const [name, edit] = useState(item?.name ?? ''),
    [permissions, set] = useState(item?.permissions ?? []);
  const mutable =
    can('roles.manage') &&
    (!item || (!protectedTarget(item) && can(...item.permissions) && !item.archivedAt));
  const title = item ? t('Update role', 'کردار بدلیں') : t('Create role', 'کردار بنائیں');
  return (
    <Read q={q}>
      {({ data }) => {
        const active = data.filter(
          (p) => p.scope === 'TENANT' && ACTIVE_TENANT_PERMISSIONS.some((k) => k === p.code),
        );
        return (
          <Panel title={item?.name ?? title}>
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (!mutable) return;
                review(
                  item
                    ? change('patch', 'roles/{id}', { name, permissions }, item.id)
                    : change('post', 'roles', { name, permissions }),
                  title,
                  name + ' · ' + permissions.join(', '),
                  close,
                );
              }}
            >
              <Field
                label={t('Role name', 'کردار کا نام')}
                value={name}
                on={edit}
                required
                disabled={!mutable || !!item?.system}
              />
              {item?.system && <Tag>{t('Default role', 'بنیادی کردار')}</Tag>}
              <p>
                {permissions.length} / {active.length} ·{' '}
                {t(
                  'Maximum 20 grants per change. Locked permissions exceed your delegation limit.',
                  'فی تبدیلی زیادہ سے زیادہ ۲۰ اختیارات۔ مقفل اختیارات آپ کی حد سے باہر ہیں۔',
                )}
              </p>
              <div className={grid}>
                {[...new Set(active.map((p) => p.code.split('.')[0]))].map((group) => (
                  <fieldset key={group} className="space-y-1 rounded-lg border border-border p-3">
                    <legend className="font-semibold">{group}</legend>
                    {active
                      .filter((p) => p.code.startsWith(group + '.'))
                      .map((p) => (
                        <label className="flex min-h-11 items-center gap-2" key={p.code}>
                          <input
                            type="checkbox"
                            disabled={!mutable || !p.delegableByCaller}
                            checked={permissions.includes(p.code)}
                            onChange={() => set(toggle(permissions, p.code))}
                          />
                          <bdi>{p.code}</bdi>
                          {!p.delegableByCaller && ' 🔒'}
                        </label>
                      ))}
                  </fieldset>
                ))}
              </div>
              {mutable && (
                <div className={bar}>
                  <Button
                    type="submit"
                    disabled={permissions.length > 20 || protectedTarget({ name })}
                  >
                    {title}
                  </Button>
                  {item && (
                    <Minor
                      onClick={() =>
                        review(
                          change('patch', 'roles/{id}', { archive: true }, item.id),
                          t('Archive role', 'کردار محفوظ کریں'),
                          item.name,
                          close,
                        )
                      }
                    >
                      {t('Archive role', 'کردار محفوظ کریں')}
                    </Minor>
                  )}
                </div>
              )}
            </form>
          </Panel>
        );
      }}
    </Read>
  );
}
export function Roles() {
  const { t, can, dirty } = useBook(),
    list = useList({ sortBy: 'name', sortOrder: 'asc' }),
    allowed = can('roles.read'),
    q = useRead('roles', list.f, '', allowed);
  const [selection, open] = useState<Role | 'new'>(),
    close = () => {
      dirty(false);
      open(undefined);
    };
  if (!allowed) return <Denied />;
  return (
    <Page
      num={21}
      title={t('Roles and permissions', 'کردار اور اختیارات')}
      actions={
        selection ? (
          <Minor onClick={close}>{t('Close', 'بند کریں')}</Minor>
        ) : (
          can('roles.manage') && (
            <Button onClick={() => open('new')}>{t('New role', 'نیا کردار')}</Button>
          )
        )
      }
    >
      {selection ? (
        <RoleForm item={selection === 'new' ? undefined : selection} close={close} />
      ) : (
        <Panel>
          <FiltersBar list={list} search dates={false} sort={['name', 'id']}>
            <Select
              label={t('Include archived', 'محفوظ شدہ بھی')}
              options={['true', 'false']}
              blank
              {...list.bind('includeArchived')}
            />
          </FiltersBar>
          <Read q={q}>
            {({ data, meta }) => (
              <>
                <Table
                  heads={[
                    t('Role', 'کردار'),
                    t('Type', 'قسم'),
                    t('Permissions', 'اختیارات'),
                    t('Status', 'حالت'),
                  ]}
                  rows={data.map((r) => [
                    <Minor key={r.id} onClick={() => open(r)}>
                      {r.name}
                    </Minor>,
                    r.system ? 'DEFAULT' : 'CUSTOM',
                    r.permissions.length,
                    r.archivedAt ? 'ARCHIVED' : protectedTarget(r) ? 'PROTECTED' : 'ACTIVE',
                  ])}
                />
                <Pager list={list} meta={meta} />
              </>
            )}
          </Read>
        </Panel>
      )}
    </Page>
  );
}
function Assign({ member, close }: { member?: Data<'members/{id}'>; close: () => void }) {
  const { t, can } = useBook(),
    review = useReview(),
    list = useList({ limit: '50' }),
    q = useRead('roles', list.f);
  const [roleIds, set] = useState(member?.roles.map((r) => r.id) ?? []),
    [email, edit] = useState('');
  const title = member ? t('Assign roles', 'کردار دیں') : t('Send invitation', 'دعوت بھیجیں');
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!roleIds.length) return;
        review(
          member
            ? change('patch', 'members/{id}', { roleIds, version: member.version }, member.id)
            : change('post', 'invitations', { email, roleId: roleIds[0]! }),
          title,
          [member?.email ?? email, ...roleIds].join(' · '),
          close,
        );
      }}
    >
      {!member && (
        <Field
          label={t('Staff email', 'رکن کی ای میل')}
          type="email"
          required
          value={email}
          on={edit}
        />
      )}
      <Read q={q}>
        {({ data, meta }) => (
          <>
            <fieldset className={grid}>
              <legend>{t('Delegable roles', 'دستیاب کردار')}</legend>
              {data
                .filter((r) => !protectedTarget(r))
                .map((r) => (
                  <label key={r.id} className="flex min-h-11 items-center gap-2">
                    <input
                      type={member ? 'checkbox' : 'radio'}
                      name="role"
                      checked={roleIds.includes(r.id)}
                      disabled={!can(...r.permissions)}
                      onChange={() => set(member ? toggle(roleIds, r.id) : [r.id])}
                    />
                    {r.name}
                  </label>
                ))}
            </fieldset>
            <Pager list={list} meta={meta} />
            <Button type="submit" disabled={!roleIds.length}>
              {title}
            </Button>
          </>
        )}
      </Read>
    </form>
  );
}
function Member({ id, close }: { id: string; close: () => void }) {
  const q = useRead('members/{id}', {}, id),
    { context } = useTenant(),
    { t, can } = useBook(),
    review = useReview();
  return (
    <Read q={q}>
      {({ data: m }) => (
        <Panel title={m.email}>
          <p>
            {m.status} · {m.roles.map((r) => r.name).join(', ')} · v{m.version}
          </p>
          {id !== context?.membership.id &&
          !m.roles.some(protectedTarget) &&
          m.status !== 'REVOKED' ? (
            <>
              {can('staff.manage', 'roles.read') && (
                <Assign key={m.version} member={m} close={close} />
              )}
              {can('staff.suspend') && (
                <div className={bar}>
                  {([m.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE', 'REVOKED'] as const).map(
                    (status) => (
                      <Minor
                        key={status}
                        onClick={() =>
                          review(
                            change('patch', 'members/{id}', { status, version: m.version }, id),
                            t('Change membership', 'رکنیت بدلیں'),
                            m.email + ' · ' + status,
                            close,
                          )
                        }
                      >
                        {status === 'ACTIVE'
                          ? t('Restore', 'بحال کریں')
                          : status === 'SUSPENDED'
                            ? t('Suspend', 'معطل کریں')
                            : t('Revoke membership', 'رکنیت ختم کریں')}
                      </Minor>
                    ),
                  )}
                </div>
              )}
            </>
          ) : (
            <Tag>{t('Protected', 'محفوظ')}</Tag>
          )}
        </Panel>
      )}
    </Read>
  );
}
function Invitations() {
  const { t } = useBook(),
    review = useReview(),
    list = useList({ status: 'PENDING' }),
    q = useRead('invitations', list.f);
  return (
    <Panel title={t('Invitations', 'دعوتیں')}>
      <FiltersBar list={list} dates={false} search sort={['expiresAt', 'email', 'id']}>
        <Select
          label={t('Invitation status', 'دعوت کی حالت')}
          blank
          options={['PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED']}
          {...list.bind('status')}
        />
      </FiltersBar>
      <Read q={q}>
        {({ data, meta }) => (
          <>
            <Table
              heads={[
                t('Email', 'ای میل'),
                t('Role', 'کردار'),
                t('Status', 'حالت'),
                t('Expires', 'میعاد'),
                t('Action', 'عمل'),
              ]}
              rows={data.map((x) => [
                x.email,
                x.roleName,
                x.status,
                x.expiresAt,
                x.status === 'PENDING' || x.status === 'EXPIRED' ? (
                  <div className={bar} key={x.id}>
                    <Minor
                      onClick={() =>
                        review(
                          change('post', 'invitations/{id}/resend', {}, x.id),
                          t('Resend invitation', 'دوبارہ بھیجیں'),
                          x.email,
                        )
                      }
                    >
                      {t('Resend', 'دوبارہ بھیجیں')}
                    </Minor>
                    {x.status === 'PENDING' && (
                      <Minor
                        onClick={() =>
                          review(
                            change('delete', 'invitations/{id}', undefined, x.id),
                            t('Revoke invitation', 'دعوت واپس لیں'),
                            x.email,
                          )
                        }
                      >
                        {t('Revoke', 'واپس لیں')}
                      </Minor>
                    )}
                  </div>
                ) : null,
              ])}
            />
            <Pager list={list} meta={meta} />
          </>
        )}
      </Read>
    </Panel>
  );
}
export function Staff() {
  const { t, can, dirty } = useBook(),
    list = useList(),
    q = useRead('members', list.f, '', can('staff.read'));
  const [id, select] = useState(''),
    close = () => {
      dirty(false);
      select('');
    };
  if (!can('staff.read') && !can('staff.invite')) return <Denied />;
  return (
    <Page
      num={20}
      title={t('Staff', 'عملہ')}
      actions={
        id ? (
          <Minor onClick={close}>{t('Close', 'بند کریں')}</Minor>
        ) : (
          can('staff.invite', 'roles.read') && (
            <Button onClick={() => select('new')}>{t('Invite staff', 'رکن بلائیں')}</Button>
          )
        )
      }
    >
      {id === 'new' ? (
        <Panel>
          <Assign close={close} />
        </Panel>
      ) : id ? (
        <Member id={id} close={close} />
      ) : (
        <>
          {can('staff.read') && (
            <Panel title={t('Members', 'ارکان')}>
              <FiltersBar list={list} search dates={false} sort={['status', 'id']}>
                <Select
                  label={t('Member status', 'رکنیت کی حالت')}
                  blank
                  options={['ACTIVE', 'SUSPENDED', 'REVOKED']}
                  {...list.bind('status')}
                />
              </FiltersBar>
              <Read q={q}>
                {({ data, meta }) => (
                  <>
                    <Table
                      heads={[t('Member', 'رکن'), t('Roles', 'کردار'), t('Status', 'حالت')]}
                      rows={data.map((x) => [
                        <Minor key={x.id} onClick={() => select(x.id)}>
                          {x.email}
                        </Minor>,
                        x.roles.map((r) => r.name).join(', '),
                        x.status,
                      ])}
                    />
                    <Pager list={list} meta={meta} />
                  </>
                )}
              </Read>
            </Panel>
          )}
          {can('staff.invite') && <Invitations />}
        </>
      )}
    </Page>
  );
}
