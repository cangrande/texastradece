// Creates .dev.vars with random secrets if it does not exist. Safe to re-run.
import { existsSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

const path = new URL("../.dev.vars", import.meta.url);
if (existsSync(path)) {
  console.log(".dev.vars already exists, leaving it alone.");
} else {
  const vars = `# Local development secrets (gitignored). Regenerate with: rm .dev.vars && node scripts/setup-local.mjs
SESSION_SECRET=${randomBytes(32).toString("hex")}
STRIPE_WEBHOOK_SECRET=whsec_${randomBytes(24).toString("hex")}
PAYMENT_MODE=mock
EMAIL_MODE=console
NEXT_PUBLIC_TDLR_STATUS=pending
SITE_URL=http://localhost:8787
TDLR_COURSE_NUMBER=PENDING-ASSIGNMENT
TDLR_PROVIDER_NUMBER=PENDING-ASSIGNMENT
STRIPE_SECRET_KEY=
STRIPE_PRICE_SINGLE=
STRIPE_PRICE_BULK=
RESEND_API_KEY=
`;
  writeFileSync(path, vars, { mode: 0o600 });
  console.log("Wrote .dev.vars with random SESSION_SECRET and STRIPE_WEBHOOK_SECRET.");
}
