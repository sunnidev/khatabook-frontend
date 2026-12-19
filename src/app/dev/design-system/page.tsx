'use client';

import * as React from 'react';
import { notFound } from 'next/navigation';
import { getClientEnv } from '@/lib/env';
import { AuthShell } from '@/components/layout/auth-shell';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Breadcrumb } from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import {
  AccountingDateInput,
  AdvanceIndicator,
  DecimalInput,
  MoneyDisplay,
} from '@/components/money';
import {
  BusinessUnavailable,
  ConflictState,
  EmptyState,
  ErrorState,
  FeatureUnavailable,
  LoadingState,
  PermissionDenied,
  ReadOnlyState,
  SessionExpired,
} from '@/components/states';

/**
 * Development-only Design System Showcase (§9).
 * Strictly isolated from business routes and gated on NEXT_PUBLIC_ENABLE_DESIGN_SHOWCASE=true.
 */
export default function DesignSystemShowcasePage() {
  const { NEXT_PUBLIC_ENABLE_DESIGN_SHOWCASE } = getClientEnv();
  const [checked, setChecked] = React.useState(true);
  const [switched, setSwitched] = React.useState(false);

  if (!NEXT_PUBLIC_ENABLE_DESIGN_SHOWCASE) {
    notFound();
  }

  return (
    <AuthShell>
      <div className="space-y-8 py-4">
        <div className="space-y-2">
          <Badge variant="accent">Dev-only Fixture · Ledger Green (D-015)</Badge>
          <h1 className="text-3xl font-semibold tracking-tight">KhataFlow Design System</h1>
          <Breadcrumb
            items={[
              { label: 'Dev', href: '/dev/design-system' },
              { label: 'Design System Showcase' },
            ]}
          />
        </div>

        <Tabs defaultValue="primitives">
          <TabsList>
            <TabsTrigger value="primitives">Primitives</TabsTrigger>
            <TabsTrigger value="financial">Financial</TabsTrigger>
            <TabsTrigger value="states">States</TabsTrigger>
          </TabsList>

          <TabsContent value="primitives" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Buttons &amp; Badges</CardTitle>
                <CardDescription>Approved Ledger Green semantic roles.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <Button variant="primary">Primary</Button>
                  <Button variant="secondary">Secondary</Button>
                  <Button variant="accent">Accent</Button>
                  <Button variant="ghost">Ghost</Button>
                  <Button variant="destructive">Destructive</Button>
                  <Button disabled>Disabled</Button>
                </div>
                <Separator />
                <div className="flex flex-wrap gap-2">
                  <Badge variant="default">Default</Badge>
                  <Badge variant="primary">Primary</Badge>
                  <Badge variant="success">Success</Badge>
                  <Badge variant="warning">Warning</Badge>
                  <Badge variant="error">Error</Badge>
                  <Badge variant="info">Info</Badge>
                </div>
                <Separator />
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="demo-input">Input</Label>
                    <Input id="demo-input" placeholder="Al-Noor Traders" />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="demo-textarea">Notes</Label>
                    <Textarea id="demo-textarea" placeholder="Audit reason…" />
                  </div>
                </div>
                <div className="flex items-center gap-6">
                  <label className="inline-flex items-center gap-2 text-sm">
                    <Checkbox checked={checked} onCheckedChange={(v) => setChecked(Boolean(v))} />
                    <span>Checkbox</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-sm">
                    <Switch checked={switched} onCheckedChange={setSwitched} />
                    <span>Switch</span>
                  </label>
                </div>
                <Alert variant="info" title="Informational Alert">
                  Semantic color paired with icon and explicit text label.
                </Alert>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="financial" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Lossless Financial Primitives (PKR)</CardTitle>
                <CardDescription>Zero JS floating-point math; LTR tabular digits.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap items-center gap-6">
                  <MoneyDisplay amount="700.00" kind="receivable" label="Receivable" size="lg" />
                  <MoneyDisplay amount="1250.00" kind="payable" label="Payable" size="lg" />
                  <AdvanceIndicator label="Customer Advance" amount="200.00" />
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <DecimalInput precisionKind="money" defaultValue="1100.00" aria-label="Amount" />
                  <DecimalInput
                    precisionKind="quantity"
                    defaultValue="2.5000"
                    aria-label="Quantity"
                  />
                  <AccountingDateInput defaultValue="2026-12-19" aria-label="Book date" />
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="states" className="space-y-4">
            <LoadingState />
            <EmptyState description="No invoices match the selected filters." />
            <ErrorState requestId="00000000-0000-4000-8000-000000000001" />
            <PermissionDenied />
            <SessionExpired />
            <ConflictState />
            <BusinessUnavailable />
            <FeatureUnavailable />
            <ReadOnlyState />
          </TabsContent>
        </Tabs>
      </div>
    </AuthShell>
  );
}
