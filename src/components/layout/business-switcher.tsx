'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Building2, Check, ChevronsUpDown, Plus } from 'lucide-react';
import { apiClient, type MembershipSummary } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/provider';
import { queryKeys } from '@/lib/query/keys';
import { useTenant } from '@/lib/tenant/provider';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

export function BusinessSwitcher() {
  const router = useRouter();
  const tCommon = useTranslations('common');
  const tShell = useTranslations('business.shell');
  const tSelect = useTranslations('business.select');
  const { user } = useAuth();
  const { tenantId, context, hasUnsavedChanges, switchTenant } = useTenant();
  const [open, setOpen] = React.useState(false);
  const [pendingTarget, setPendingTarget] = React.useState<string | null>(null);

  const membershipsQuery = useQuery({
    queryKey: user ? queryKeys.me.memberships(user.userId) : ['me', 'anonymous', 'memberships'],
    queryFn: async ({ signal }) => (await apiClient.getMemberships(signal)).data.data,
    enabled: user !== null,
    staleTime: 30_000,
  });

  const memberships: readonly MembershipSummary[] = membershipsQuery.data ?? [];
  const currentName = context?.business.name ?? tCommon('switchBusiness');

  const requestSwitch = (targetId: string) => {
    setOpen(false);
    if (targetId === tenantId) return;
    if (hasUnsavedChanges) {
      setPendingTarget(targetId);
      return;
    }
    void switchTenant(targetId);
  };

  const confirmSwitch = () => {
    if (!pendingTarget) return;
    const target = pendingTarget;
    setPendingTarget(null);
    void switchTenant(target);
  };

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="secondary"
            size="compact"
            role="combobox"
            aria-expanded={open}
            aria-label={`${tCommon('switchBusiness')}: ${currentName}`}
            className="max-w-[240px] justify-between gap-2 px-3"
            data-testid="business-switcher-trigger"
          >
            <span className="inline-flex min-w-0 items-center gap-2">
              <Building2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <span dir="ltr" className="ltr-isolate truncate font-semibold">
                {currentName}
              </span>
            </span>
            <ChevronsUpDown className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-80 p-0">
          <Command>
            <CommandInput placeholder={tCommon('switchBusiness')} />
            <CommandList>
              <CommandEmpty>{tSelect('emptyTitle')}</CommandEmpty>
              <CommandGroup heading={tCommon('allBusinesses')}>
                {memberships.map((m) => {
                  const isCurrent = m.tenantId === tenantId;
                  return (
                    <CommandItem
                      key={m.tenantId}
                      value={`${m.name} ${m.slug}`}
                      disabled={!m.selectable}
                      onSelect={() => {
                        if (m.selectable) requestSwitch(m.tenantId);
                      }}
                      className="flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-medium">{m.name}</span>
                          {!m.selectable ? (
                            <Badge variant="warning">{m.businessStatus}</Badge>
                          ) : null}
                        </div>
                        <p className="truncate text-xs text-muted">
                          {m.roles.join(', ')} ·{' '}
                          <span dir="ltr" className="ltr-isolate">
                            {m.slug}
                          </span>
                        </p>
                      </div>
                      {isCurrent ? (
                        <Check
                          className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                      ) : null}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
              <CommandSeparator />
              <CommandGroup>
                <CommandItem
                  value="__create_business__"
                  onSelect={() => {
                    setOpen(false);
                    router.push('/business/new');
                  }}
                >
                  <Plus className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span>{tCommon('createBusiness')}</span>
                </CommandItem>
                <CommandItem
                  value="__all_businesses__"
                  onSelect={() => {
                    setOpen(false);
                    router.push('/business/select');
                  }}
                >
                  <Building2 className="h-4 w-4 text-muted" aria-hidden="true" />
                  <span>{tCommon('allBusinesses')}</span>
                </CommandItem>
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      <AlertDialog
        open={pendingTarget !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setPendingTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tShell('switchConfirmTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{tShell('switchConfirmBody')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tCommon('cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={confirmSwitch}>{tCommon('confirm')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
