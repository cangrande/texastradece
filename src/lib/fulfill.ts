import { db, env, COURSE_TITLE, PRICE_BULK_CENTS, PRICE_SINGLE_CENTS } from "./env";
import { randomFrom } from "./crypto";
import { audit, emailLicenseConflict, findDuplicateEnrollment, parseStudent, provisionEnrollment, upsertStudent } from "./enroll";
import { sendEmail } from "./email";

export type CheckoutSessionObject = {
  id: string;
  payment_status?: string;
  amount_total?: number;
  customer_email?: string | null;
  metadata?: Record<string, string>;
};

const VOUCHER_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function makeVoucherCode(): string {
  return `TXCE-${randomFrom(VOUCHER_ALPHABET, 4)}-${randomFrom(VOUCHER_ALPHABET, 4)}`;
}

export async function fulfillCheckout(s: CheckoutSessionObject): Promise<string> {
  if (s.payment_status && s.payment_status !== "paid") return "not_paid_ignored";
  const m = s.metadata ?? {};
  const site = env().SITE_URL;
  if (m.kind === "bulk") return fulfillBulk(s, m, site);
  if (m.kind === "single") return fulfillSingle(s, m, site);
  await audit(null, "enrolled", { skipped: "unknown_kind", session: s.id });
  return "unknown_kind";
}

async function fulfillSingle(s: CheckoutSessionObject, m: Record<string, string>, site: string): Promise<string> {
  const already = await db().prepare("SELECT id FROM enrollments WHERE stripe_session_id = ?").bind(s.id).first<{ id: string }>();
  if (already) return "already_fulfilled";
  const parsed = parseStudent({ email: m.email ?? s.customer_email, first: m.first, last: m.last, license: m.license, licenseType: m.licenseType, licenseExp: m.licenseExp, phone: m.phone });
  const payer = (m.email ?? s.customer_email ?? "").toString();
  if ("error" in parsed) {
    await audit(null, "enrolled", { skipped: "invalid_metadata", session: s.id, error: parsed.error });
    return "invalid_metadata";
  }
  const stu = parsed.student;
  const dup = await findDuplicateEnrollment(stu.license);
  const conflict = await emailLicenseConflict(stu);
  if (dup || conflict) {
    await audit(null, "enrolled", { skipped: dup ? "duplicate_course" : "email_license_conflict", session: s.id });
    await sendEmail(
      payer || stu.email,
      "Action needed: your TexasTradeCE payment could not be enrolled",
      `We received a payment (${s.id}) but could not create the enrollment because ${dup ? "this license number already has this TDLR course" : "the email is registered to a different license"}. We will refund it. Reply to this email with questions.`,
    );
    return dup ? "duplicate_course" : "email_license_conflict";
  }
  const user = await upsertStudent(stu);
  const id = await provisionEnrollment({ userId: user.id, stripeSessionId: s.id, meta: { amount: s.amount_total ?? PRICE_SINGLE_CENTS, kind: "single" } });
  await sendEmail(
    user.email,
    `Receipt and next steps: ${COURSE_TITLE}`,
    `Hello ${user.legal_first_name},\n\nThank you for your purchase ($${((s.amount_total ?? PRICE_SINGLE_CENTS) / 100).toFixed(2)}). Your enrollment (${id}) is ready.\n\nSign in with this email address at ${site}/login (we email you a one-time code), then open ${site}/course.\n\nSeat time is tracked while the lesson tab is visible. The course needs the full 200 minutes plus the quizzes.\n\nTexasTradeCE`,
  );
  return "enrolled";
}

async function fulfillBulk(s: CheckoutSessionObject, m: Record<string, string>, site: string): Promise<string> {
  const d = db();
  const existing = await d.prepare("SELECT COUNT(*) AS n FROM vouchers WHERE stripe_session_id = ?").bind(s.id).first<{ n: number }>();
  if (existing && existing.n > 0) return "already_fulfilled";
  const qty = Math.max(1, Math.min(500, parseInt(m.quantity ?? "0", 10) || 0));
  const purchaser = (m.email ?? s.customer_email ?? "").toLowerCase();
  if (!purchaser || qty < 5) {
    await audit(null, "enrolled", { skipped: "invalid_bulk_metadata", session: s.id });
    return "invalid_bulk_metadata";
  }
  const codes = new Set<string>();
  while (codes.size < qty) codes.add(makeVoucherCode());
  const now = Date.now();
  await d.batch(
    [...codes].map((code) =>
      d
        .prepare("INSERT INTO vouchers (code, purchaser_email, company_name, stripe_session_id, created_at) VALUES (?, ?, ?, ?, ?)")
        .bind(code, purchaser, m.company || null, s.id, now),
    ),
  );
  await audit(null, "enrolled", { kind: "bulk_vouchers", session: s.id, quantity: qty, amount: s.amount_total ?? qty * PRICE_BULK_CENTS });
  await sendEmail(
    purchaser,
    `Your ${qty} TexasTradeCE seat vouchers`,
    `Thank you${m.company ? `, ${m.company}` : ""}. Each code below is good for one electrician to take ${COURSE_TITLE}.\n\nRedeem at ${site}/redeem (each electrician enters their own name and TDLR license number).\n\n${[...codes].join("\n")}\n\nTexasTradeCE`,
  );
  return `vouchers:${qty}`;
}
