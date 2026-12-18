import { db } from "@/lib/env";
import { sha256Hex, timingSafeEqual } from "@/lib/crypto";
import { err, json, readJson, sameOrigin, str } from "@/lib/http";
import { sessionCookieHeader, signSession } from "@/lib/session";

export const dynamic = "force-dynamic";
const MAX_ATTEMPTS = 5;

export async function POST(req: Request) {
  if (!sameOrigin(req)) return err("Cross-origin request blocked.", 403);
  const body = await readJson(req);
  const email = str(body?.email, 254).toLowerCase();
  const code = str(body?.code, 10);
  if (!email || !/^\d{6}$/.test(code)) return err("Enter the 6-digit code.");
  const d = db();
  const now = Date.now();
  const otp = await d
    .prepare("SELECT id, code_hash FROM auth_otps WHERE email = ? AND consumed_at IS NULL AND expires_at > ? AND attempts < ? ORDER BY created_at DESC LIMIT 1")
    .bind(email, now, MAX_ATTEMPTS)
    .first<{ id: string; code_hash: string }>();
  if (!otp) return err("That code is expired or locked. Request a new one.", 401);
  // Count the attempt first so parallel guesses cannot exceed the limit.
  const bump = await d.prepare("UPDATE auth_otps SET attempts = attempts + 1 WHERE id = ? AND attempts < ? AND consumed_at IS NULL").bind(otp.id, MAX_ATTEMPTS).run();
  if (!bump.meta.changes) return err("That code is expired or locked. Request a new one.", 401);
  if (!timingSafeEqual(otp.code_hash, await sha256Hex(`${email}:${code}`))) return err("Incorrect code.", 401);
  const used = await d.prepare("UPDATE auth_otps SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL").bind(now, otp.id).run();
  if (!used.meta.changes) return err("That code was already used.", 401);
  const user = await d.prepare("SELECT id FROM users WHERE email = ?").bind(email).first<{ id: string }>();
  if (!user) return err("No account for that email. Enroll first.", 401);
  const secure = new URL(req.url).protocol === "https:";
  return json({ ok: true }, 200, { "set-cookie": sessionCookieHeader(await signSession(user.id), secure) });
}
