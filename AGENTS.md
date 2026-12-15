# AGENTS.md

Instructions for Hermes Agent and other coding agents working in this repository.

## Project Overview

Queue management, counter operations, staff attendance, rating, WhatsApp chat, and online-request tracking system for **BPS Provinsi Jambi** (`loket`).

- **Framework**: Next.js 16 (App Router), React 19, TypeScript (`strict: true`), Tailwind CSS v4
- **Database**: MySQL with Prisma ORM v6 (`prisma/schema.prisma`)
- **Realtime**: Firebase Realtime Database (`firebase-admin` on server, `firebase` on client)
- **Messaging**: WhatsApp linked-device integration via `@whiskeysockets/baileys`
- **Integrations**: Google Sheets REST API (`src/lib/google-sheets.ts`), Excel import/export (`xlsx`)
- **Auth**: Stateless HS256 JWT stored in `loket_session` HTTP-only cookie (`jose` in `src/lib/auth.ts`)

## Essential Commands

```bash
# Development server
npm run dev

# Lint (ESLint + eslint-config-next)
npm run lint

# Typecheck
npx tsc --noEmit

# Production build (prebuild automatically runs `prisma generate`)
npm run build

# Database
npx prisma generate
npx prisma migrate deploy
npx prisma db seed          # Requires SUPER_ADMIN_USERNAME in env
npm run migrate:admin-levels

# Docker
docker compose up --build
docker compose --profile localdb up --build
```

> **Note**: There is currently no automated test suite configured in `package.json`. Verify changes with `npm run lint`, `npx tsc --noEmit`, and `npm run build` (when schema/runtime changes warrant it).

## Repository Layout

- `middleware.ts` — Route & API authorization for `/loket`, `/admin`, `/attendance`, `/online-requests`, `/whatsapp`, `/profile`, `/rekap-saya`, and protected `/api/*` endpoints.
- `src/app/` — App Router pages and API route handlers (`src/app/api/**`).
  - Public/kiosk/display: `/kiosk`, `/display`, `/rating`, `/login`
  - Officer pages: `/loket/[id]`, `/attendance`, `/online-requests`, `/whatsapp`, `/rekap-saya`, `/profile`
  - Admin pages: `/admin/*` (`assignments`, `attendance-recap`, `penilaian-petugas`, `rating-recap`, `security-officers`, `services`, `users`, `visitors`, `whatsapp`)
- `src/components/AppNav.tsx` — Shared navigation bar.
- `src/lib/` — Core server/client utilities:
  - `auth.ts` — JWT sign/verify, `AdminLevel` helpers, `SessionPayload`
  - `prisma.ts` — Global `PrismaClient` singleton
  - `time.ts` — `Asia/Jakarta` timezone, shift windows, and date-range helpers
  - `realtime.ts` — Rebuilds today's queue snapshot from MySQL and pushes to Firebase RTDB
  - `firebase-admin.ts` / `firebase-client.ts` — Firebase initialization (safe no-op if unconfigured)
  - `whatsapp.ts` — Baileys socket lifecycle, QR state, in-memory message store, media handling
  - `google-sheets.ts` — Service-account JWT auth + Google Sheets read/append
  - `my-recap.ts`, `staff-evaluation.ts` — Officer recap and evaluation logic
- `prisma/` — `schema.prisma`, `migrations/`, and `seed.js`
- `scripts/` — `docker-entrypoint.sh` and `migrate-admin-levels.js`

## Critical Architecture Rules & Gotchas

### 1. Auth, Roles, and `adminLevel` (Do NOT Use `isAdmin`)
- `User.adminLevel` (`AdminLevel | null`) has replaced legacy `isAdmin`:
  - `SUPER_ADMIN`: full operational + evaluation admin access
  - `ADMIN_OPERASIONAL`: operational `/admin/*` access (blocked from `/admin/penilaian-petugas`)
  - `ADMIN_PENILAIAN`: evaluation-only admin (`/admin/penilaian-petugas`), logs in directly as `role: "ADMIN"`
  - `null`: regular officer (`LAYANAN_PUBLIK` or `PERMINTAAN_DATA` via daily `Assignment`)
- `SUPER_ADMIN` and `ADMIN_OPERASIONAL` log in as officers by default (checking today's `Assignment`), and switch to admin or substitute mode via `POST /api/auth/switch-mode` from `/profile`.
- **Never** reintroduce `isAdmin` on `SessionPayload` or `User` Prisma queries. Always use `adminLevel` and the helpers in `src/lib/auth.ts` (`isOperationalAdmin`, `isEvaluationAdmin`, `getAdminHomePath`).
- Keep `middleware.ts` matcher and role checks synchronized whenever adding protected pages or API routes.

### 2. Timezone & Shift Boundaries (`Asia/Jakarta`)
- Server containers often run in UTC, while operations run in WIB (`Asia/Jakarta`).
- **Always** use helpers from `src/lib/time.ts` (`getNowInAppTimezone`, `getTodayRange`, `getDateRange`, `getTodayDate`, `parseLocalDate`, `formatLocalDate`, `getLoginEligibleShifts`, `getShiftSettings`) instead of raw `new Date()` day boundaries.

### 3. Realtime Display & Queue State
- Queue mutations (`generate`, `call`, `complete`, `update-service`, etc.) call `pushRealtimeState()` from `src/lib/realtime.ts`, which queries today's `Queue`/`Counter` state in MySQL and writes to Firebase RTDB ref `"state"`.
- Keep `pending` unpaginated in `buildRealtimeState()` — the loket UI intentionally paginates 15 items per page on the client so items beyond 15 remain accessible.
- Do not assume Firebase is always configured in local dev: `firebaseDb` in `src/lib/firebase-admin.ts` can be `null`.

### 4. WhatsApp Integration (Baileys)
- `@whiskeysockets/baileys` is configured in `next.config.ts` under `serverExternalPackages`; keep it there so Next.js bundling does not break it.
- Chat history in `src/lib/whatsapp.ts` is stored in server process memory (lost on restart).
- Incoming `@lid` JIDs must be preserved as-is for replies; `status@broadcast` and broadcast messages are filtered out.

### 5. Database & Seeding
- Always import `prisma` from `@/lib/prisma` (never instantiate `new PrismaClient()` in route handlers or libs).
- `prisma/seed.js` requires `SUPER_ADMIN_USERNAME` to be set.
- `scripts/docker-entrypoint.sh` runs `prisma db push` and `prisma db seed` automatically on container start unless `PRISMA_DB_PUSH_ON_START=0` / `PRISMA_SEED_ON_START=0`.

## Coding Conventions

- Use the `@/*` path alias (maps to `./src/*`).
- Keep client/server boundaries clean (`firebase-admin`, `prisma`, `whatsapp`, `google-sheets` are server-only).
- Preserve existing Indonesian UI copy and domain terminology (`Loket`, `Layanan Publik`, `Permintaan Data`, `Presensi`, `Penugasan`, `Penilaian Petugas`) when editing user-facing pages.
- Do not edit or commit secrets/runtime artifacts: `.env*`, `.baileys_auth/`, `firebase/*.json`, `google/*.json`, `public/whatsapp-media/`.
