import { db } from "@/lib/env";
import { randomInt, sha256Hex, uuid } from "@/lib/crypto";
import { err, json, readJson, sameOrigin, str } from "@/lib/http";
import { sendEmail } from "@/lib/email";
import { validEmail } from "@/lib/enroll";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return err("Cross-origin request blocked.", 403);
  const body = await readJson(req);
  const email = str(body?.email, 254).toLowerCase();
  if (!validEmail(email)) return err("Enter a valid email address.");
  const d = db();
  const now = Date.now();
  const recent = await d.prepare("SELECT COUNT(*) AS n FROM auth_otps WHERE email = ? AND created_at > ?").bind(email, now - 15 * 60_000).first<{ n: number }>();
  if ((recent?.n ?? 0) >= 5) return err("Too many codes requested. Try again in 15 minutes.", 429);
  const code = String(randomInt(1_000_000)).padStart(6, "0");
  await d
    .prepare("INSERT INTO auth_otps (id, email, code_hash, attempts, expires_at, created_at) VALUES (?, ?, ?, 0, ?, ?)")
    .bind(uuid(), email, await sha256Hex(`${email}:${code}`), now + 10 * 60_000, now)
    .run();
  const user = await d.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
  // Same response whether or not the account exists (no account enumeration).
  if (user) {
    await sendEmail(email, "Your TexasTradeCE sign-in code", `Your sign-in code is ${code}\n\nIt expires in 10 minutes. If you did not request it, ignore this email.`);
  }
  return json({ ok: true });
}
