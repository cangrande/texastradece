import { db, env, REVIEWER_EMAIL } from "@/lib/env";
import { uuid } from "@/lib/crypto";
import { err, json, readJson, sameOrigin, str } from "@/lib/http";
import { verifyPasswordHash } from "@/lib/password";
import { sessionCookieHeader, signSession } from "@/lib/session";

export const dynamic = "force-dynamic";

const WINDOW_MS = 15 * 60_000;
const MAX_FAILURES = 10;

/**
 * Static username + password login for the TDLR course reviewer account ONLY.
 * Students and admin sign in by emailed code. The password is checked against the
 * REVIEWER_PASSWORD_HASH secret (PBKDF2). Optional REVIEWER_ACCESS_UNTIL (YYYY-MM-DD) ends access.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return err("Cross-origin request blocked.", 403);
  const body = await readJson(req);
  const email = str(body?.email, 254).toLowerCase();
  const password = typeof body?.password === "string" ? body.password.slice(0, 200) : "";
  const d = db();
  const now = Date.now();
  const fails = await d
    .prepare("SELECT COUNT(*) AS n FROM password_login_attempts WHERE ok = 0 AND created_at > ?")
    .bind(now - WINDOW_MS)
    .first<{ n: number }>();
  if ((fails?.n ?? 0) >= MAX_FAILURES) return err("Too many failed attempts. Try again in 15 minutes.", 429);

  const until = env().REVIEWER_ACCESS_UNTIL;
  const expired = !!until && /^\d{4}-\d{2}-\d{2}$/.test(until) && now > Date.parse(`${until}T23:59:59Z`);
  const ok = email === REVIEWER_EMAIL && !expired && (await verifyPasswordHash(password, env().REVIEWER_PASSWORD_HASH));
  await d.prepare("INSERT INTO password_login_attempts (id, email, ok, created_at) VALUES (?, ?, ?, ?)").bind(uuid(), email, ok ? 1 : 0, now).run();
  if (!ok) return err(expired ? "Reviewer access has expired. Contact support@texastradece.com." : "Incorrect username or password.", 401);

  const user = await d.prepare("SELECT id FROM users WHERE email = ? AND role = 'reviewer'").bind(REVIEWER_EMAIL).first<{ id: string }>();
  if (!user) return err("Reviewer account is not set up. Run the seed script.", 500);
  const secure = new URL(req.url).protocol === "https:";
  return json({ ok: true }, 200, { "set-cookie": sessionCookieHeader(await signSession(user.id), secure) });
}
