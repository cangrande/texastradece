# TexasTradeCE

Online 4-hour Texas electrician continuing education (2026 NEC, Texas law, NFPA 70E). Next.js App Router on Cloudflare Workers via `@opennextjs/cloudflare`, D1 (SQLite), private R2.

> **Status: draft build.** All lesson and quiz content is labeled `DRAFT - PENDING SME REVIEW` (in the seed data and in the UI), the site shows "Pending TDLR Approval", and certificates are watermarked SAMPLES until `NEXT_PUBLIC_TDLR_STATUS=approved`. Read `GO_LIVE_SETUP.md`, especially "Open items before TDLR submission".

## Local development

Requirements: Node 22+, npm. No Stripe CLI or Cloudflare account is needed locally.

```bash
npm install
node scripts/setup-local.mjs      # writes .dev.vars with random SESSION_SECRET + STRIPE_WEBHOOK_SECRET (gitignored)
npm run db:migrate                # applies migrations/ to the local D1 (stored in .wrangler/state)
npm run db:seed                   # 8 lessons, 24 quiz questions, admin + reviewer accounts
npm run preview                   # opennextjs-cloudflare build + preview on http://localhost:8787
```

`npm run preview` runs the real Workers runtime (workerd) with local D1 and R2, which is what `scripts/verify.mjs` tests. For faster UI iteration you can use `npm run dev` (Next dev server on :3000 with the same bindings); set `SITE_URL=http://localhost:3000` in `.dev.vars` if you do.

Reset the database at any time with `npm run db:reset` (stop the preview server first).

### Signing in locally (email OTP)

`EMAIL_MODE=console` writes every email to the D1 table `dev_outbox` and to the server log instead of sending it. Because the admin outbox page itself needs a login, read your first code from the terminal:

```bash
npx wrangler d1 execute texastradece-db --local --command "select to_email, subject, body_text from dev_outbox order by created_at desc limit 5"
```

Once signed in as the admin you can read all mail at `/admin/outbox`.

| Account | Role | What it does |
| --- | --- | --- |
| `niccolo@tyrantinc.com` | admin | `/admin` (TDLR CSV export, mark reported) and `/admin/outbox`. Nobody else can open these. |
| `reviewer@texastradece.com` | reviewer | Signs in with a static password at `/login/reviewer` (local password: `.reviewer-password.local`, created by `node scripts/setup-local.mjs`). `/course` unlocks all 8 lessons immediately for TDLR content evaluation. No certificate is issued to this account. |
| anyone who enrolls | student | Lessons unlock in order; each needs the full 1,500 seconds and a passed quiz (2 of 3). |

### Payments in mock mode

With `PAYMENT_MODE=mock` (the local default) `/enroll` creates a row in `pending_checkouts` and sends you to `/mock-checkout`. The "Simulate successful payment" button makes the server POST an HMAC-signed `checkout.session.completed` event to `/api/webhooks/stripe`, signed exactly like Stripe (`Stripe-Signature: t=...,v1=HMAC_SHA256(secret, "t.payload")` using `STRIPE_WEBHOOK_SECRET`) and verified by the same code path that will verify real Stripe events. In any other mode `/mock-checkout` and its API return 404.

To try real Stripe test mode on your own machine, run `scripts/bootstrap-stripe.sh` (needs the Stripe CLI), then follow the instructions it prints.

### Verification

```bash
npm run typecheck
npm run build
node scripts/verify.mjs
```

`verify.mjs` starts its own server (resets the local DB, runs `opennextjs-cloudflare build`, then `preview`) unless something already answers on `VERIFY_BASE` (default `http://localhost:8787`), in which case it reuses that server and leaves existing data alone. It prints PASS/FAIL for the 7 checks in PRD section 6 plus 4 extra checks and exits non-zero on any failure. The run takes about 2 to 3 minutes because the seat-time test uses a real 15 second heartbeat gap.

There are no test-only endpoints in the app. Long-running state (a completed course, a stale heartbeat clock) is seeded with `wrangler d1 execute --local`.

## How seat time works

* The browser sends a heartbeat every 15 seconds, only while the tab is visible. Hiding the tab sends a pause and stops the timer.
* The heartbeat carries no duration. The server computes credit from its own clock and the previous heartbeat for the enrollment: no credit for the first beat, no credit if more than 20 seconds have passed (clock jump, sleep, forged gap), and at most 16 seconds of credit per beat. Parallel tabs share one clock so time cannot be double counted.
* No partial credit: a lesson completes only with its full 1,500 seconds and a passed quiz; the course completes only when all 8 lessons do (12,000 seconds).

## Layout

```
src/app            pages and API routes (see list below)
src/lib            env, session, otp/auth, progress, certificate (pdf-lib), stripe signing, admin CSV
migrations/        D1 schema (PRD schema + lessons, quiz_questions, pending_checkouts)
content/           lesson markdown (original drafts) and quiz bank
scripts/           seed, setup-local, verify, bootstrap-stripe.sh, deploy-stripe-live.sh
```

Routes: `/`, `/enroll`, `/redeem`, `/login`, `/mock-checkout`, `/checkout/success`, `/course`, `/admin`, `/admin/outbox`, `/api/webhooks/stripe`, `/api/certificate/[id]`, plus `/api/checkout`, `/api/redeem`, `/api/auth/*`, `/api/course`, `/api/lesson/[id]`, `/api/quiz`, `/api/progress/heartbeat`, `/api/admin/*`, `/api/mock-checkout/complete`.

## Configuration

| Variable | Local (`.dev.vars`) | Production (`wrangler.jsonc` / secrets) |
| --- | --- | --- |
| `SESSION_SECRET` | random | secret |
| `PAYMENT_MODE` | `mock` | `stripe` |
| `EMAIL_MODE` | `console` | `resend` |
| `NEXT_PUBLIC_TDLR_STATUS` | `pending` | `pending` until TDLR approves, then `approved` |
| `TDLR_COURSE_NUMBER`, `TDLR_PROVIDER_NUMBER` | placeholders | set when TDLR issues them |
| `STRIPE_WEBHOOK_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_PRICE_SINGLE`, `STRIPE_PRICE_BULK` | local test values | secrets |
| `RESEND_API_KEY` | unused | secret |

`wrangler.jsonc` follows the PRD. The compatibility date `2026-12-18` was accepted by the installed workerd (1.20261216.x), so it was not lowered.
