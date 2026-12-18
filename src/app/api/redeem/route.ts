import { db } from "@/lib/env";
import { emailLicenseConflict, findDuplicateEnrollment, parseStudent, provisionEnrollment, upsertStudent } from "@/lib/enroll";
import { sendEmail } from "@/lib/email";
import { err, json, readJson, sameOrigin, str } from "@/lib/http";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return err("Cross-origin request blocked.", 403);
  const body = await readJson(req);
  if (!body) return err("Invalid request.");
  const code = str(body.code, 20).toUpperCase();
  if (!/^TXCE-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)) return err("Voucher codes look like TXCE-XXXX-XXXX.");
  const parsed = parseStudent(body);
  if ("error" in parsed) return err(parsed.error);
  const s = parsed.student;
  const d = db();

  const v = await d.prepare("SELECT code, redeemed_at FROM vouchers WHERE code = ?").bind(code).first<{ code: string; redeemed_at: number | null }>();
  if (!v) return err("That voucher code was not found.", 404);
  if (v.redeemed_at) return err("That voucher has already been redeemed.", 409);
  if (await findDuplicateEnrollment(s.license)) {
    return err("This license number already has this TDLR course on file, so the voucher cannot be used for it. Ask your employer to use the voucher for a different electrician.", 409, { code: "duplicate_course" });
  }
  const conflict = await emailLicenseConflict(s);
  if (conflict) return err(conflict, 409);

  const user = await upsertStudent(s);
  // Claim the voucher atomically, then enroll; release the claim if enrolling fails.
  const claim = await d.prepare("UPDATE vouchers SET redeemed_by_user_id = ?, redeemed_at = ? WHERE code = ? AND redeemed_at IS NULL").bind(user.id, Date.now(), code).run();
  if (!claim.meta.changes) return err("That voucher has already been redeemed.", 409);
  try {
    await provisionEnrollment({ userId: user.id, voucher: code, meta: { kind: "voucher" } });
  } catch (e) {
    console.error("redeem failed", e);
    await d.prepare("UPDATE vouchers SET redeemed_by_user_id = NULL, redeemed_at = NULL WHERE code = ?").bind(code).run();
    return err("Could not enroll. You may already be enrolled in this course.", 409);
  }
  await sendEmail(user.email, "Your TexasTradeCE voucher was redeemed", `Hello ${user.legal_first_name},\n\nYou are enrolled. Sign in at ${env().SITE_URL}/login with this email address (we send a one-time code), then open ${env().SITE_URL}/course.\n\nTexasTradeCE`);
  return json({ ok: true });
}
