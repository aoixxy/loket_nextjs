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
- `instrumentation.ts` — Next.js Node.js startup hook (`register()`). Auto-starts WhatsApp (Baileys) and the assignment-reminder scheduler when enabled.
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
  - `assignment-reminder.ts` & `assignment-reminder-message.ts` — Shift assignment reminder scheduler, group target resolution (`WhatsAppReminderGroup` DB table + `WHATSAPP_ASSIGNMENT_GROUP` env fallback), and message formatting
  - `google-sheets.ts` — Service-account JWT auth + Google Sheets read/append
  - `my-recap.ts`, `staff-evaluation.ts` — Officer recap and evaluation logic
- `prisma/` — `schema.prisma`, `migrations/`, and `seed.js`
- `scripts/` — `docker-entrypoint.sh` and `migrate-admin-levels.js`

## System Architecture

### 1. High-Level Request & Data Flow
- **Client UI (Next.js App Router + React 19 + Tailwind CSS v4)** communicates with **Next.js Route Handlers (`src/app/api/**`)** over HTTP/JSON.
- **Auth & Routing (`middleware.ts`)** validates the `loket_session` HTTP-only JWT cookie on protected pages and API routes before requests reach handlers.
- **Primary Persistence (MySQL + Prisma ORM)** stores all transactional and master data (`User`, `Service`, `Counter`, `Queue`, `Visitor`, `Rating`, `SecurityOfficer`, `Assignment`, `Attendance`, `ShiftSetting`, `WhatsAppReminderGroup`).
- **Realtime Broadcast (Firebase RTDB)** acts as a push layer for `/display` and `/loket/[id]`. MySQL remains the source of truth; `pushRealtimeState()` rebuilds today's snapshot from MySQL and writes to RTDB ref `"state"`. When Firebase is unconfigured locally, `/display` can fall back to polling `/api/queue/current` via `NEXT_PUBLIC_DISPLAY_POLL_FALLBACK="1"`.

### 2. Authentication & RBAC Architecture
- **Stateless JWT (`src/lib/auth.ts`)**: HS256 token signed with `AUTH_SECRET`, stored in `loket_session` cookie.
- **Roles & `AdminLevel`**:
  - `User.adminLevel`: `SUPER_ADMIN` | `ADMIN_PENILAIAN` | `ADMIN_OPERASIONAL` | `null`.
  - `SessionPayload.role`: `"ADMIN"` | `"LAYANAN_PUBLIK"` | `"PERMINTAAN_DATA"` | `null`.
- **Login Flow (`/api/auth/login`)**:
  - `ADMIN_PENILAIAN` logs in directly with `role: "ADMIN"` (accesses `/admin/penilaian-petugas` only).
  - `SUPER_ADMIN`, `ADMIN_OPERASIONAL`, and regular officers log in as officers by default: the handler checks today's `Assignment` (matching active/eligible shifts in `Asia/Jakarta` or open `Attendance` check-in).
  - `SUPER_ADMIN` and `ADMIN_OPERASIONAL` switch between officer mode, admin mode, or substitute mode via `POST /api/auth/switch-mode` from `/profile`.

### 3. Queue & Counter Operations
- **Kiosk (`/kiosk` -> `POST /api/queue/generate`)**: Creates `Visitor` + `Queue` (`PENDING`), pushes realtime state, and optionally sends a WhatsApp notification (`WHATSAPP_NOTIFY_QUEUE_CREATED="1"`).
- **Counter (`/loket/[id]`)**:
  - `POST /api/queue/call` transitions `PENDING` -> `CALLED`, assigns `counterId` and officer, pushes realtime state, and optionally notifies visitor via WhatsApp (`WHATSAPP_NOTIFY_QUEUE_CALLED="1"`).
  - `POST /api/queue/complete` transitions `CALLED` -> `COMPLETED` and can append `Permintaan Data` rows to Google Sheets when `GOOGLE_SHEETS_ENABLED="1"`.
  - `POST /api/queue/update-service` & `POST /api/queue/update-staff-purpose` update service/purpose details and refresh realtime state.
- **Rating (`/rating` -> `POST /api/rating`)**: Records overall score + per-officer scores (`publicOfficerScore`, `dataOfficerScore`, `securityOfficerScore`) linked 1:1 to `Queue`.

### 4. Attendance, Assignments & Recaps
- **Assignments (`Assignment`)**: Daily shift (`PAGI` | `SIANG`) and role (`LAYANAN_PUBLIK` | `PERMINTAAN_DATA`) schedules, manageable via `/admin/assignments` including Excel import.
- **Attendance (`/attendance`, `/api/attendance/*`)**: Check-in/check-out per shift & role with configurable shift windows and early check-in buffer (`ShiftSetting`).
- **Recaps & Evaluation**: `/rekap-saya` (`src/lib/my-recap.ts`) for officer self-recap/export, `/admin/attendance-recap`, `/admin/rating-recap`, `/admin/visitors`, and `/admin/penilaian-petugas` (`src/lib/staff-evaluation.ts`).

### 5. WhatsApp & Assignment Reminder Architecture
- **Baileys Socket (`src/lib/whatsapp.ts`)**: Runs as a singleton in the Node.js process, storing auth credentials in `WHATSAPP_AUTH_DIR` (`.baileys_auth/`), media cache in `WHATSAPP_MEDIA_DIR` (`public/whatsapp-media/`), and chat history in process memory.
- **Startup Hook (`instrumentation.ts`)**: On Node.js server boot, if `WHATSAPP_ASSIGNMENT_REMINDER="1"` or `WHATSAPP_AUTO_START="1"`, initializes the Baileys socket and starts the reminder scheduler.
- **Reminder Scheduler (`src/lib/assignment-reminder.ts`)**: Polls every `WHATSAPP_ASSIGNMENT_REMINDER_POLL_MS` (min 30s, default 60s), checks `ShiftSetting` start times, and sends a formatted roster (`src/lib/assignment-reminder-message.ts`) within `WHATSAPP_ASSIGNMENT_REMINDER_MINUTES` (default 30 min) before shift start. Target groups come from `WhatsAppReminderGroup` in MySQL with fallback to `WHATSAPP_ASSIGNMENT_GROUP`. Deduplication is persisted in `.whatsapp-reminder-state.json`.

### 6. Google Sheets Integration (`src/lib/google-sheets.ts`)
- Uses a Google Service Account (`GOOGLE_SHEETS_CLIENT_EMAIL`, `GOOGLE_SHEETS_PRIVATE_KEY`) to mint RS256 JWTs via `jose` and exchange them for OAuth2 access tokens.
- Powers `/online-requests` (`GET/POST /api/sheets/online-requests`) and optional append-on-complete sync.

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
