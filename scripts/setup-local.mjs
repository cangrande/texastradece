// Creates .dev.vars with random secrets if it does not exist, and makes sure a local TDLR reviewer
// password exists (plaintext in .reviewer-password.local, hash in .dev.vars; both gitignored). Safe to re-run.
import { existsSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { hashPassword, randomPassword } from "./hash-reviewer-password.mjs";

const path = new URL("../.dev.vars", import.meta.url);
const pwPath = new URL("../.reviewer-password.local", import.meta.url);

if (existsSync(path)) {
  console.log(".dev.vars already exists, leaving its other values alone.");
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

const current = readFileSync(path, "utf8");
const hasHash = /^REVIEWER_PASSWORD_HASH=pbkdf2-sha256\$/m.test(current);
if (!hasHash || !existsSync(pwPath)) {
  const password = randomPassword();
  const line = `REVIEWER_PASSWORD_HASH=${hashPassword(password)}`;
  if (/^REVIEWER_PASSWORD_HASH=.*$/m.test(current)) writeFileSync(path, current.replace(/^REVIEWER_PASSWORD_HASH=.*$/m, line), { mode: 0o600 });
  else appendFileSync(path, `${current.endsWith("\n") ? "" : "\n"}${line}\n`);
  writeFileSync(pwPath, `${password}\n`, { mode: 0o600 });
  console.log("Local reviewer password written to .reviewer-password.local (hash in .dev.vars).");
}
