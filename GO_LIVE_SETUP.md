# GO LIVE SETUP

Everything below runs on your own machine (it needs your Cloudflare and Stripe logins). Nothing here was executed during the cloud build, so treat the Stripe CLI commands in particular as untested and read each script before running it.

## Open items before TDLR submission

Do these before you mail the MUL101 and ELC100N packet or flip the site to approved.

1. **Subject matter expert review of all drafts.** The 8 lessons (`content/lessons/*.md`) and 24 quiz questions (`content/curriculum.mjs`) were written by an AI as original summaries and are labeled `DRAFT - PENDING SME REVIEW` in the database and the UI. A licensed Texas electrician must read every lesson and question, correct anything inaccurate, add the exact code and rule citations they are comfortable with (the drafts deliberately cite only Article 100, Article 120, Article 130, 210.8(F), Occupations Code Chapter 1305, 16 TAC Chapter 73 and NFPA 70E by name), and confirm each lesson genuinely fills 25 minutes. Then remove the draft banner (change `DRAFT_LABEL`/the seed `review_status`, re-seed). The quiz pass mark (2 of 3) is also a placeholder decision. Nothing was copied from NFPA or NEC text, and reviewers must keep it that way (NFPA 70E and the NEC are copyrighted).
2. **Independently verify the regulatory claims against tdlr.texas.gov.** None of these could be checked during the build (no access to tdlr.texas.gov) and some rest only on the PRD and the operator's notes:
   * 2026 NEC adoption in Texas, effective September 1, 2026 (cited in the PRD as 16 TAC §73.100)
   * the limited GFCI amendment at 210.8(F), including exactly what it changes (lesson 1.3 only describes it generically)
   * the 2026 NEC reorganization into new Article 120 (load calculations) and Article 130 (energy management)
   * the 4-hour requirement, the 50-minute CE hour (200 minutes total), the required subject areas, and that the 100/50/50 minute split across NEC, law and NFPA 70E is acceptable
   * fees: MUL101 $200 and ELC100N $100, and the mailing address and physical-address rules
   * the completion reporting deadline (the app assumes 7 days, target under 24 hours), and whether TDLR wants a specific electronic format. The CSV columns in `src/lib/admin.ts` are a working layout, not TDLR's
   * the license type names in the enrollment form (`src/lib/enroll.ts`), the no-repeat-course rule wording, and whether licensees need a certificate or a different record
3. **Stripe TexasTradeCE sub-account.** Create it in the Dashboard (under the eurodrivepass login) so statements read TEXASTRADECE. Both Stripe scripts refuse to continue on another account without an explicit override.
4. **Physical street address for Form MUL101.** A P.O. Box is not accepted as the physical address of record. Put the real address on the form and in the site footer/certificate provider block if TDLR wants it there.
5. Other items you still own: replace `TDLR_COURSE_NUMBER` / `TDLR_PROVIDER_NUMBER` with the real numbers when issued, set up Resend (domain authentication) and Cloudflare Email Routing, write terms/refund/privacy pages, and decide who answers `support@texastradece.com`.
6. **Reviewer test login.** Form ELC100N needs a test login for TDLR evaluators. Give them the URL `https://texastradece.com/login/reviewer`, username `reviewer@texastradece.com`, and the password you generate below. This is a static password login (no emailed code), available only to that one account; students and admin still sign in by emailed code. Set `REVIEWER_ACCESS_UNTIL` to one year after filing if you want access to end automatically (leave unset for no expiry). After 10 failed attempts in 15 minutes the login pauses for 15 minutes.

## Production deploy (PRD section 6 sequence)

### 1. Confirm the Stripe sub-account

In the Stripe Dashboard confirm the `TexasTradeCE` sub-account exists under the eurodrivepass login and that you can see live mode.

### 2. Cloudflare resources

```bash
npx wrangler login
npx wrangler d1 create texastradece-db            # copy the printed database_id into wrangler.jsonc (replace LOCAL_DEV_ID)
npx wrangler r2 bucket create texastradece-private-certs   # leave public access OFF (default)
npx wrangler d1 migrations apply texastradece-db --remote
node scripts/seed.mjs --remote                    # lessons, quiz, admin + reviewer accounts

openssl rand -hex 32 | npx wrangler secret put SESSION_SECRET
npx wrangler secret put RESEND_API_KEY

# TDLR reviewer password: prints a random password + its hash. Keep the password for Form ELC100N.
node scripts/hash-reviewer-password.mjs
# then store ONLY the hash as a secret (paste the REVIEWER_PASSWORD_HASH line value):
npx wrangler secret put REVIEWER_PASSWORD_HASH
# optional: end reviewer access on a date (YYYY-MM-DD)
echo 2027-12-31 | npx wrangler secret put REVIEWER_ACCESS_UNTIL
```

`wrangler.jsonc` already sets the production defaults `PAYMENT_MODE=stripe`, `EMAIL_MODE=resend`, `NEXT_PUBLIC_TDLR_STATUS=pending`, `SITE_URL=https://texastradece.com`. If the Worker does not exist yet, deploy once first (step 5) or let `wrangler secret put` offer to create it.

### 3. Stripe live products, prices, webhook, secrets

```bash
scripts/deploy-stripe-live.sh --live            # add --project NAME if you use a named CLI profile
```

It finds or creates the two live products and the $9.95 / $7.95 prices (looked up by `metadata.app=texastradece`), registers `https://texastradece.com/api/webhooks/stripe` for `checkout.session.completed`, and pushes `STRIPE_SECRET_KEY`, `STRIPE_PRICE_SINGLE`, `STRIPE_PRICE_BULK` and `STRIPE_WEBHOOK_SECRET` to Cloudflare. Stripe only reveals a webhook signing secret when the endpoint is created: if the endpoint already exists the script says so and leaves the secret alone. Prefer a restricted live key (`LIVE_STRIPE_SECRET_KEY=rk_live_...`) with only Checkout Sessions write access.

For a test-mode dry run on your laptop first, use `scripts/bootstrap-stripe.sh`, set `PAYMENT_MODE=stripe` in `.dev.vars`, run `stripe listen --forward-to localhost:8787/api/webhooks/stripe`, and buy with a test card.

### 4. Approval switch (only after TDLR issues the numbers)

Until then the site shows "Pending TDLR Approval" and every certificate is a watermarked SAMPLE. When TDLR issues the Provider # and Course #:

```bash
# in wrangler.jsonc "vars": set NEXT_PUBLIC_TDLR_STATUS to "approved",
# TDLR_COURSE_NUMBER and TDLR_PROVIDER_NUMBER to the real values
npm run deploy
```

Enrollments created while the course number was a placeholder carry that placeholder in `enrollments.tdlr_course_number`; decide with TDLR how to treat them (best: do not sell to real students until approved).

### 5. Deploy

```bash
npm run deploy      # opennextjs-cloudflare build && deploy
```

Then add the custom domain `texastradece.com` to the Worker (Workers & Pages, Settings, Domains), enable Cloudflare Email Routing (support@, tdlr@, billing@ to niccolo@tyrantinc.com), and add the Resend SPF/DKIM/DMARC records.

### 6. Smoke test production

Buy one seat with a real card on the sub-account and refund it, sign in with the emailed code, confirm `/admin` works for niccolo@tyrantinc.com only, and confirm `/mock-checkout` returns 404.

## Operating notes

* Report completions to TDLR within 7 days (target under 24 hours): `/admin`, download the CSV, submit to TDLR, select the rows and press "Mark reported" (this also emails each licensee and logs a note to the admin address).
* Certificates are private. They are served only through `/api/certificate/[id]` after the session user is checked against the enrollment owner (admin may also fetch). There are no pre-signed URLs and the R2 bucket must stay non-public.
* Certificates tell the licensee to keep a copy for at least 1 year.
