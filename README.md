# Galmee Pharmacy

See which drugs expire next month and how much money is sitting in them.

Part of **Galmee**, business systems for Ethiopian businesses, by Alpha. A mobile-first installable web app (PWA) for small pharmacies, in Amharic (default), Afaan Oromo and English, built for cheap Android phones at 360 px wide. Dates are shown in the Ethiopian calendar and stored as Gregorian.

Live: https://galmee-pharmacy.vercel.app

## What it does

| Area | Screens | Where |
| --- | --- | --- |
| Till | Search or scan a drug (phone camera), cash / Telebirr / credit sale, receipt (58 or 80 mm print, Telegram), "asked for it, not in stock" log; keeps selling offline | `src/app/(app)/sell`, `src/app/(app)/sales/[id]` |
| Stock | Stock list with expiry colours (red under 30 days, amber under 90), receive a delivery or purchase order, write off expired batches, import drugs from a CSV sheet, weekly buy list (A4 or 80 mm) | `src/app/(app)/stock` |
| Credit | Customers, limits (owners and managers can go over with a reason), statements, repayments | `src/app/(app)/customers` |
| Reports | Daily closing (cash vs Telebirr vs credit, per staff member, credit overrides), today / week / Ethiopian month, CSV export, owner-only export of all data to Excel | `src/app/(app)/reports` |
| Staff | Invite managers and staff with a one-time code or QR, change roles, deactivate | `src/app/(app)/staff`, `src/app/join` |
| Public | Check a signed receipt code (`/verify`, works offline once opened) | `src/app/verify` |

The owner also gets an evening summary on Telegram (sales, cash vs Telebirr, expiring items, low stock) from the shared Galmee bot.

## Stack

- Next.js (App Router) + TypeScript + Tailwind CSS, shadcn-style primitives in `src/components/ui`, Galmee design components in `src/components/galmee`
- Supabase (shared Galmee project): Postgres with row-level security per business, Auth (email + password), Edge Functions for Telegram and SMS
- next-intl with the locale in a cookie (no URL prefix); all visible text in `messages/{am,om,en}.json`
- Offline: a service worker (`public/sw.js`) that keeps the app shell and the screens each person opened (removed on log out), an IndexedDB queue for sales (each with a `client_ref`, so a retry never records a sale twice) and a saved drug list for searching without a network

## Run it locally

Needs Node.js 20 or newer.

```bash
cp .env.example .env.local   # publishable values only
npm install
npm run dev                  # http://localhost:3000
```

Sign up, then create your pharmacy on the onboarding screen. Each business only ever sees its own rows.

## Environment variables

| Name | Where | What |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | `.env.local`, Vercel | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `.env.local`, Vercel | Supabase publishable (anon) key. Safe in the browser: row-level security protects the data |
| `GALMEE_SIGNED_RECEIPTS` | Vercel (server) | `on` prints a signed check code (QR) on every receipt. Leave unset until `/verify` is live |
| `GALMEE_VERIFY_BASE` | Vercel (server, optional) | Address printed in the receipt QR. Default `https://galmee-pharmacy.vercel.app/verify` |
| `SENTRY_DSN` | Vercel (server, optional) | Sends server errors to Sentry (`src/instrumentation.ts`): error, stack, route and path only, never cookies, query strings or form data. Unset means nothing is sent |

Secret keys (Telegram bot token, AfroMessage, Chapa) live only in Supabase Edge Function secrets. Never put them in `.env.local`, Vercel or the repo.

## Checks

```bash
npm test          # vitest: calendar, money and receipt rules, offline queue, imports, message keys in all 3 languages
npm run lint
npm run build
npm audit --omit=dev
```

Notebook reading quality gate (calls the paid reader, so it never runs in `npm test`):

```bash
NOTEBOOK_EVAL_DIR=/path/to/pages GEMINI_API_KEY=... npm run eval:notebook
```

The folder holds, per real notebook page, its photo and a `<id>.json` file with every line as the owner confirms it (`{"id", "kind": "customer_balances" | "stock_count", "photo", "rows": [{"name", "value" (santim or units), "phone"?}]}`). Keep it out of the repo: real pages carry customers' names and phones. The run prints row detection, amount, name and phone accuracy per page and fails below 85 % amount or 95 % rows, or with fewer than 5 pages. Raw answers are saved in `<folder>/answers/` for comparing instruction changes.

Spoken entries language gate (also paid, also outside `npm test`):

```bash
VOICE_EVAL_DIR=/path/to/recordings GEMINI_API_KEY=... [GOOGLE_STT_API_KEY=...] npm run eval:voice
```

One `<id>.json` per recording: `{"id", "lang": "am" | "om" | "en", "speaker" (a short code), "audio", "target": ["weighing" | "repayment" | "sale"], "expected": <the draft meant>}`. Each voice path is scored per language on intent (kind, numbers and payment method all right), name, no draft and wrong drafts; a language ships at 80 % intent with at least 50 recordings from 2 speakers. The tables and the SHIP/HOLD lines are written to `<folder>/verdict.md`. Keep the recordings out of the repo.

Screenshots at 360 and 1280 px: `npm run build && npx next start -p 3123 &`, then `npm run screenshots` (needs Playwright and Chromium).

## Database

Everything this app adds to the shared database starts with `ph_` and lives in `supabase/migrations/` (in the order applied). Shared Galmee objects (businesses, items, batches, sales, customers, notifications) are not changed here.

- Money and stock only change through database functions (`ph_record_sale`, `ph_receive_delivery`, `ph_record_repayment`, `ph_queue_sale_receipt`, ...). Each checks the caller's business and role.
- Every `ph_` table has `tenant_id`, row-level security on, and policies on the caller's business.
- `supabase/tests/` holds one SQL test per change, including cross-business checks (another business sees 0 rows and gets "not found"). Each test runs inside a single `do $$ ... $$` block that ends by raising `RESULTS: n/n`, so nothing it creates is kept. Run one in the Supabase SQL editor and read the result in the error message.
- After changing the schema, update `src/lib/database.types.ts` (core and `ph_` objects only).

## Deploy

The repo is linked to Vercel: every push to `main` deploys production. For a new deployment:

1. Import the repo in Vercel (framework: Next.js, no build settings to change).
2. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (and the two optional `GALMEE_` variables above).
3. In Supabase Auth, URL configuration: set the site URL to the deployed address and add it to the redirect URLs, so sign-up confirmation links come back to the app.
4. Apply any new files in `supabase/migrations/` and run their tests before shipping code that uses them.
5. Open the deployed site on a phone, install it (Add to home screen), and check one sale in airplane mode: it should be queued and sent when the phone is back online.

## Project layout

- `src/app/(auth)`: login and sign-up; `src/app/(app)`: logged-in screens inside the app shell
- `src/actions`: server actions (validated with zod, re-check the session and role)
- `src/server/dal`: the only code that talks to the database (`server-only`)
- `src/lib`: pure logic with tests (calendar, expiry, receipts, offline queue, imports, exports); `src/lib/galmee` is shared with the other Galmee apps unchanged
- `messages/`: translations; `docs/DESIGN.md`: palette, type and layout rules; `docs/screenshots/`: screen captures

See `ROADMAP.md` for progress.
