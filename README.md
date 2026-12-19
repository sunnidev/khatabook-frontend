# KhataFlow web dashboard

## Phase 11 · Super Admin

The [snapshot](contracts/openapi.snapshot.json) now has 106 operations on 85 paths, SHA-256 `05DDE10FBF95360F20289C36B67DDE497DD5C302CCD4AABFFDB81D0E50D49EB9`. The sections below document the Phase 10 foundation. Run `npm.cmd run api:check` and `npm.cmd run check` here. Only regenerate with `npm.cmd run api:types` after reviewing the backend export.

After the setup below, enable the isolated development backend and provision a synthetic operator using the backend README. Set `$env:PLATFORM_ENABLED='true'` in the Next.js terminal only and run `npm.cmd run dev`. Run `npm.cmd run proxy:https` in another terminal if that proxy is not already running. Visit https://127.0.0.1:8443/platform/login using the configured local origin. Enter the enrolled operator email, password and fresh TOTP. Without activation the notice remains. Keep all database, factor and signing secrets out of the web environment.

For automated verification use PostgreSQL 18 binaries in PG_BIN, Docker Redis, Chrome, the built sibling backend and built frontend. Run `node scripts/run-live-e2e.mjs` for the ordinary dashboard and `node scripts/run-live-e2e.mjs --platform` separately for the console. Both runs create and remove disposable services. Platform screenshots default to temporary storage so the submitted evidence survives repeated verification. Set KF_UPDATE_PLATFORM_SHOTS=1 only for a deliberate evidence refresh. No persistent operator is seeded.

Run `npm.cmd test -- src/tests/components/platform.test.tsx` for isolated component behavior, `npm.cmd run test:coverage` for V8 coverage and `node scripts/run-live-e2e.mjs --platform --grep closeout` for the targeted management workflows. The full platform command runs both browser scenarios. Keep the synthetic credentials and failure artifacts private. The browser runner disables platform traces and automatic failure screenshots.

This repository owns the independent **Next.js App Router** web application for KhataFlow (`frontend/`). All business logic, authorization, financial posting, and PostgreSQL persistence remain centralized in the Fastify REST API (`../backend`).

---

## Phase 10 · Next.js Frontend Initialization, Design System, Authentication & Dashboard Foundation · `COMPLETED` (Owner-Approved 2026-12-19)

- **Scope:** Owner-approved on `2026-12-19` for **local development and isolated testing only** (`D-037`–`D-040` approved dev-only; no production deployment, no Phase 11 Super Admin operational UI, no Phase 12 full business CRUD).
- **Stack:** Next.js `16.5.3` (App Router, Turbopack), React `19.3.1`, TypeScript `5.9.3` (strict), Tailwind CSS `4.3.5`, Radix UI (`radix-ui@1.9.1`), TanStack Query `5.108.9`, React Hook Form `7.94.0` + Zod `4.6.7`, `next-intl@4.17.4`, `next-themes@0.4.6`, Vitest `5.1.2`, Playwright `1.66.1`, `@axe-core/playwright@4.14.1`.
- **Dependency policy:** `.npmrc` pins `save-exact=true` and `ignore-scripts=true` (zero `--force`, zero `--legacy-peer-deps`, zero npm overrides). `package-lock.json` SHA-256 `3D4FB83C672F998D951A3482E43E554821CA7D2DDC1E8013F6A1BFBA4560FBB8` (`755` entries; full & production `npm audit` = `0` vulnerabilities).
- **Pinned OpenAPI 3.1.0 contract:** `contracts/openapi.snapshot.json` (`82` operations across `64` paths; SHA-256 `78180C98617585C5962E7945C0DFAC577EF3B0DC0F2B267271C23133E1303915`) → generated `src/lib/api/schema.d.ts` (SHA-256 `DD15248ADCEF0D1191C66766C65DB1ED312C497EF968D1548496BEF64136EEB5`).

### Implemented Routes (12 Approved + 1 Dev-Only)

- `/` (authoritative `/api/v1/me` redirect)
- Auth (`AuthShell`): `/login` (`WEB-B-001`), `/register` (`WEB-B-002`), `/forgot-password` (`WEB-B-003`), `/reset-password` (`WEB-B-004`), `/verify-email`
- Account (`AccountShell`): `/account` (`WEB-B-023`), `/business/new` (`WEB-B-005`), `/business/select` (`WEB-B-006`), `/invitations/accept`
- Business (`BusinessShell`): `/b/[tenant]` (`WEB-B-007` foundation + authorized `API-066` `dashboard.read` KPIs + 39-code permission-aware navigation)
- Platform (`PlatformShell`): `/platform/login` (`WEB-P-001` — honest notice that `API-006` `POST /api/v1/platform/sessions` remains disabled)
- Dev-only: `/dev/design-system` (returns `404` when `NODE_ENV === 'production'`)

### Local Setup & Verification (Windows PowerShell 5.1)

Copy `.env.example` to `.env.local` (gitignored). Fastify requires `Secure` `HttpOnly` cookies and exact `Origin`, so run the web app behind the local HTTPS reverse proxy (`https://127.0.0.1:8443`):

```powershell
npm.cmd ci                # Clean install respecting .npmrc (ignore-scripts=true)
npm.cmd run api:check     # Verify pinned OpenAPI 3.1.0 snapshot & schema.d.ts
npm.cmd run check         # api:check + typecheck + lint + format:check + vitest + next build
npm.cmd run test:coverage # Vitest V8 coverage report
npm.cmd run smoke:prod    # Compiled production server smoke + security headers + /dev/design-system 404
npm.cmd run dev           # Next.js dev server on http://127.0.0.1:3000
npm.cmd run proxy:https   # Local HTTPS reverse proxy on https://127.0.0.1:8443 -> API + Next.js
```

Disposable full-stack real-backend Playwright E2E (requires PostgreSQL 18.7 binaries + Docker for disposable `redis:8-alpine` + compiled `../backend/dist/src/server.js`):

```powershell
$env:PG_BIN = 'C:\Program Files\PostgreSQL\18\bin'
npm.cmd run test:e2e:live
```

In the complete workspace, see `../docs/frontend/FRONTEND_OVERVIEW.md`, `../docs/phases/phase-10/SUMMARY.md`, and `../docs/phases/phase-10/TEST_REPORT.md`.

---

## Historical Baselines Preserved

### Phase 02 design handover

Review App Router layout boundaries, design tokens, screen grants and the responsive component mappings before web implementation. In the complete workspace see `../docs/design/handover/NEXTJS_HANDOVER.md`. This repository retains its own environment, dependencies and release process.

### Phase 03 architecture reference · 2026-12-16 · owner-approved baseline

Keep platform and business layouts separate. Use request-scoped rendering and tenant-specific query keys. Clear prior business data on switch. Use Fastify for validation and posting. Reconcile an uncertain outcome with the original intent before confirming a receipt.

`D-013` preserves independent releases. `D-015` preserves the approved design. `D-003` and `D-016` are approved subject to their recorded gates. Use secure HttpOnly browser cookies and CSRF protection for state-changing requests. Consume the versioned contract independently and preserve the platform and tenant authorization boundaries. In the full workspace see `../docs/architecture/NEXTJS_ARCHITECTURE.md` and `../docs/architecture/API_CONTRACT_STRATEGY.md`. A standalone checkout excludes those central files. Publish only with explicit owner authorization.
