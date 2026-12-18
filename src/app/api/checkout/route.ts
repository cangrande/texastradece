import { db, env, paymentMode, BULK_MAX_SEATS, BULK_MIN_SEATS, PRICE_BULK_CENTS, PRICE_SINGLE_CENTS } from "@/lib/env";
import { randomFrom } from "@/lib/crypto";
import { emailLicenseConflict, findDuplicateEnrollment, parseStudent, validEmail } from "@/lib/enroll";
import { err, json, readJson, sameOrigin, str } from "@/lib/http";
import { createStripeCheckoutSession } from "@/lib/stripe";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return err("Cross-origin request blocked.", 403);
  const body = await readJson(req);
  if (!body) return err("Invalid request.");
  const e = env();
  const kind = body.kind === "bulk" ? "bulk" : body.kind === "single" ? "single" : null;
  if (!kind) return err("Choose single or bulk.");

  let metadata: Record<string, string>;
  let quantity = 1;
  let email: string;
  if (kind === "single") {
    const parsed = parseStudent(body);
    if ("error" in parsed) return err(parsed.error);
    const s = parsed.student;
    // TDLR no-repeat rule: block BEFORE any charge is created.
    if (await findDuplicateEnrollment(s.license)) {
      return err("This license number already has this TDLR course on file. TDLR does not allow CE credit for repeating the same course, so we cannot sell it again. Sign in at /login to continue your existing enrollment.", 409, { code: "duplicate_course" });
    }
    const conflict = await emailLicenseConflict(s);
    if (conflict) return err(conflict, 409, { code: "email_license_conflict" });
    email = s.email;
    metadata = { kind, email: s.email, first: s.first, last: s.last, license: s.license, licenseType: s.licenseType, licenseExp: s.licenseExp, phone: s.phone };
  } else {
    email = str(body.email, 254).toLowerCase();
    if (!validEmail(email)) return err("Enter the purchaser email address.");
    quantity = Math.floor(Number(body.quantity));
    if (!Number.isFinite(quantity) || quantity < BULK_MIN_SEATS || quantity > BULK_MAX_SEATS) {
      return err(`Bulk orders are ${BULK_MIN_SEATS} to ${BULK_MAX_SEATS} seats.`);
    }
    metadata = { kind, email, company: str(body.company, 120), quantity: String(quantity) };
  }
  const amount = (kind === "single" ? PRICE_SINGLE_CENTS : PRICE_BULK_CENTS) * quantity;

  let sessionId: string;
  let url: string;
  if (paymentMode() === "mock") {
    sessionId = `cs_mock_${randomFrom("abcdefghijklmnopqrstuvwxyz0123456789", 24)}`;
    url = `/mock-checkout?cs=${sessionId}`;
  } else {
    const priceId = kind === "single" ? e.STRIPE_PRICE_SINGLE : e.STRIPE_PRICE_BULK;
    if (!e.STRIPE_SECRET_KEY || !priceId) return err("Payments are not configured yet.", 503);
    try {
      const cs = await createStripeCheckoutSession({
        secretKey: e.STRIPE_SECRET_KEY,
        priceId,
        quantity,
        email,
        successUrl: `${e.SITE_URL}/checkout/success?cs={CHECKOUT_SESSION_ID}`,
        cancelUrl: `${e.SITE_URL}/enroll`,
        metadata,
      });
      sessionId = cs.id;
      url = cs.url;
    } catch (ex) {
      console.error("stripe checkout failed", ex);
      return err("Could not start checkout. Please try again.", 502);
    }
  }
  await db()
    .prepare("INSERT INTO pending_checkouts (id, kind, quantity, amount_cents, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(sessionId, kind, quantity, amount, JSON.stringify(metadata), Date.now())
    .run();
  return json({ ok: true, url, sessionId });
}
