/**
 * Canonical Phase 08 + Phase 09 active TENANT permission catalog (39 codes)
 * and permission-aware navigation model.
 *
 * UI permission checks improve usability only; Fastify remains the authoritative
 * enforcement boundary on every API call. Never derive authority from role names alone.
 */

export const ACTIVE_TENANT_PERMISSIONS = [
  // Phase 08 (10)
  'business.switch',
  'business.read',
  'business.update',
  'staff.read',
  'staff.invite',
  'staff.manage',
  'staff.suspend',
  'roles.read',
  'roles.manage',
  'audit.read',
  // Phase 09 MVP (29)
  'customers.read',
  'customers.create',
  'customers.update',
  'customers.archive',
  'suppliers.read',
  'suppliers.create',
  'suppliers.update',
  'suppliers.archive',
  'ledger.read',
  'ledger.post',
  'ledger.reverse',
  'transactions.read',
  'transactions.post',
  'invoices.read',
  'invoices.create',
  'invoices.update',
  'invoices.deleteDraft',
  'invoices.issue',
  'invoices.reverse',
  'payments.read',
  'payments.record',
  'payments.allocate',
  'payments.reverse',
  'expenses.read',
  'expenses.create',
  'expenses.update',
  'expenses.post',
  'dashboard.read',
  'reports.read',
] as const;

export type TenantPermissionCode = (typeof ACTIVE_TENANT_PERMISSIONS)[number];

export function toPermissionSet(permissions: readonly string[] | undefined): ReadonlySet<string> {
  return new Set(permissions ?? []);
}

export function hasPermission(granted: ReadonlySet<string>, code: TenantPermissionCode): boolean {
  return granted.has(code);
}

export function hasAllPermissions(
  granted: ReadonlySet<string>,
  codes: readonly TenantPermissionCode[],
): boolean {
  return codes.every((c) => granted.has(c));
}

export function hasAnyPermission(
  granted: ReadonlySet<string>,
  codes: readonly TenantPermissionCode[],
): boolean {
  return codes.some((c) => granted.has(c));
}

// Composite permission predicates mirroring Phase 09 backend enforcement (incl. closeout guards)
export const compositePermissions = {
  canViewCustomerStatement: (g: ReadonlySet<string>) =>
    hasAllPermissions(g, ['customers.read', 'ledger.read']),
  canViewSupplierStatement: (g: ReadonlySet<string>) =>
    hasAllPermissions(g, ['suppliers.read', 'ledger.read']),
  canReadPaymentMethods: (g: ReadonlySet<string>) =>
    hasAnyPermission(g, ['payments.read', 'expenses.read', 'ledger.read']),
  canAllocateInlinePayment: (g: ReadonlySet<string>) =>
    hasAllPermissions(g, ['payments.record', 'payments.allocate']),
  canPostCashKhataOrManual: (g: ReadonlySet<string>) =>
    hasAllPermissions(g, ['ledger.post', 'payments.record']),
  canPostTransfer: (g: ReadonlySet<string>) =>
    hasAllPermissions(g, ['transactions.post', 'ledger.post', 'payments.record']),
  canPostDirectIncome: (g: ReadonlySet<string>) =>
    hasAllPermissions(g, ['transactions.post', 'payments.record']),
  canPostDirectExpense: (g: ReadonlySet<string>) =>
    hasAllPermissions(g, ['transactions.post', 'payments.record', 'expenses.post']),
  canPostAdjustment: (g: ReadonlySet<string>) =>
    hasAllPermissions(g, ['transactions.post', 'ledger.post']),
  canReverseInvoice: (g: ReadonlySet<string>) => hasPermission(g, 'invoices.reverse'),
  canReversePayment: (g: ReadonlySet<string>) => hasPermission(g, 'payments.reverse'),
  canReverseLedgerOrExpense: (g: ReadonlySet<string>) => hasPermission(g, 'ledger.reverse'),
} as const;

export type NavGroupId =
  | 'overview'
  | 'parties'
  | 'khata'
  | 'invoices'
  | 'transactions'
  | 'payments'
  | 'expenses'
  | 'reports'
  | 'team'
  | 'settings';

export type NavIconName =
  | 'layout-dashboard'
  | 'users'
  | 'truck'
  | 'book-open'
  | 'arrow-left-right'
  | 'file-text'
  | 'banknote'
  | 'receipt'
  | 'bar-chart-3'
  | 'user-cog'
  | 'shield'
  | 'settings';

export interface BusinessNavItem {
  readonly id: string;
  readonly group: NavGroupId;
  readonly labelKey: string;
  readonly icon: NavIconName;
  /** Route suffix under /b/[tenant]. Empty string = landing page. */
  readonly pathSuffix: string;
  /** Phase 10 only exposes implemented routes as clickable links; Phase 12 routes are clearly labeled. */
  readonly implementedInPhase10: boolean;
  readonly plannedPhase: 10 | 12;
  /** Permission check determining visibility from live API-015 permissions[]. */
  readonly isAuthorized: (granted: ReadonlySet<string>) => boolean;
}

export const BUSINESS_NAV_GROUPS: readonly {
  readonly id: NavGroupId;
  readonly labelKey: string;
}[] = [
  { id: 'overview', labelKey: 'nav.groups.overview' },
  { id: 'parties', labelKey: 'nav.groups.parties' },
  { id: 'khata', labelKey: 'nav.groups.khata' },
  { id: 'invoices', labelKey: 'nav.groups.invoices' },
  { id: 'transactions', labelKey: 'nav.groups.transactions' },
  { id: 'payments', labelKey: 'nav.groups.payments' },
  { id: 'expenses', labelKey: 'nav.groups.expenses' },
  { id: 'reports', labelKey: 'nav.groups.reports' },
  { id: 'team', labelKey: 'nav.groups.team' },
  { id: 'settings', labelKey: 'nav.groups.settings' },
];

export const BUSINESS_NAV_ITEMS: readonly BusinessNavItem[] = [
  {
    id: 'dashboard',
    group: 'overview',
    labelKey: 'nav.items.dashboard',
    icon: 'layout-dashboard',
    pathSuffix: '',
    implementedInPhase10: true,
    plannedPhase: 10,
    // Every active member with business.switch/business.read can view the shell landing;
    // financial KPIs inside the page are separately gated on dashboard.read.
    isAuthorized: (g) =>
      hasAnyPermission(g, ['dashboard.read', 'business.read', 'business.switch']),
  },
  {
    id: 'customers',
    group: 'parties',
    labelKey: 'nav.items.customers',
    icon: 'users',
    pathSuffix: '/customers',
    implementedInPhase10: false,
    plannedPhase: 12,
    isAuthorized: (g) => hasPermission(g, 'customers.read'),
  },
  {
    id: 'suppliers',
    group: 'parties',
    labelKey: 'nav.items.suppliers',
    icon: 'truck',
    pathSuffix: '/suppliers',
    implementedInPhase10: false,
    plannedPhase: 12,
    isAuthorized: (g) => hasPermission(g, 'suppliers.read'),
  },
  {
    id: 'khata',
    group: 'khata',
    labelKey: 'nav.items.khata',
    icon: 'book-open',
    pathSuffix: '/khata',
    implementedInPhase10: false,
    plannedPhase: 12,
    isAuthorized: (g) => hasPermission(g, 'ledger.read'),
  },
  {
    id: 'invoices',
    group: 'invoices',
    labelKey: 'nav.items.invoices',
    icon: 'file-text',
    pathSuffix: '/invoices',
    implementedInPhase10: false,
    plannedPhase: 12,
    isAuthorized: (g) => hasPermission(g, 'invoices.read'),
  },
  {
    id: 'transactions',
    group: 'transactions',
    labelKey: 'nav.items.transactions',
    icon: 'arrow-left-right',
    pathSuffix: '/transactions',
    implementedInPhase10: false,
    plannedPhase: 12,
    isAuthorized: (g) => hasPermission(g, 'transactions.read'),
  },
  {
    id: 'payments',
    group: 'payments',
    labelKey: 'nav.items.payments',
    icon: 'banknote',
    pathSuffix: '/payments',
    implementedInPhase10: false,
    plannedPhase: 12,
    isAuthorized: (g) => hasPermission(g, 'payments.read'),
  },
  {
    id: 'expenses',
    group: 'expenses',
    labelKey: 'nav.items.expenses',
    icon: 'receipt',
    pathSuffix: '/expenses',
    implementedInPhase10: false,
    plannedPhase: 12,
    isAuthorized: (g) => hasPermission(g, 'expenses.read'),
  },
  {
    id: 'reports',
    group: 'reports',
    labelKey: 'nav.items.reports',
    icon: 'bar-chart-3',
    pathSuffix: '/reports',
    implementedInPhase10: false,
    plannedPhase: 12,
    isAuthorized: (g) => hasPermission(g, 'reports.read'),
  },
  {
    id: 'staff',
    group: 'team',
    labelKey: 'nav.items.staff',
    icon: 'user-cog',
    pathSuffix: '/staff',
    implementedInPhase10: false,
    plannedPhase: 12,
    isAuthorized: (g) => hasAnyPermission(g, ['staff.read', 'staff.invite', 'staff.manage']),
  },
  {
    id: 'roles',
    group: 'team',
    labelKey: 'nav.items.roles',
    icon: 'shield',
    pathSuffix: '/roles',
    implementedInPhase10: false,
    plannedPhase: 12,
    isAuthorized: (g) => hasAnyPermission(g, ['roles.read', 'roles.manage']),
  },
  {
    id: 'settings',
    group: 'settings',
    labelKey: 'nav.items.settings',
    icon: 'settings',
    pathSuffix: '/settings',
    implementedInPhase10: false,
    plannedPhase: 12,
    isAuthorized: (g) => hasAnyPermission(g, ['business.read', 'business.update', 'audit.read']),
  },
];

export function getAuthorizedNavItems(permissions: readonly string[]): readonly BusinessNavItem[] {
  const granted = toPermissionSet(permissions);
  return BUSINESS_NAV_ITEMS.filter((item) => item.isAuthorized(granted));
}
