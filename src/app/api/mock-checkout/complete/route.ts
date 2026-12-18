import { db, env, paymentMode } from "@/lib/env";
import { err, json, readJson, sameOrigin, str } from "@/lib/http";
import { signStripePayload } from "@/lib/stripe";

export const dynamic = "force-dynamic";

/** Mock mode only: fires a signed fake checkout.session.completed webhook at our own webhook route. */
export async function POST(req: Request) {
  if (paymentMode() !== "mock") return new Response("Not found", { status: 404 });
  if (!sameOrigin(req)) return err("Cross-origin request blocked.", 403);
  const body = await readJson(req);
  const cs = str(body?.cs, 80);
  const row = await db()
    .prepare("SELECT id, kind, quantity, amount_cents, metadata_json FROM pending_checkouts WHERE id = ?")
    .bind(cs)
    .first<{ id: string; kind: string; quantity: number; amount_cents: number; metadata_json: string }>();
  if (!row) return err("Unknown mock checkout session.", 404);
  const secret = env().STRIPE_WEBHOOK_SECRET;
  if (!secret) return err("STRIPE_WEBHOOK_SECRET is not set.", 500);

  const event = {
    id: `evt_mock_${row.id}`,
    object: "event",
    type: "checkout.session.completed",
    created: Math.floor(Date.now() / 1000),
    data: {
      object: {
        id: row.id,
        object: "checkout.session",
        payment_status: "paid",
        amount_total: row.amount_cents,
        currency: "usd",
        customer_email: (JSON.parse(row.metadata_json) as Record<string, string>).email,
        metadata: JSON.parse(row.metadata_json),
      },
    },
  };
  const payload = JSON.stringify(event);
  const res = await fetch(new URL("/api/webhooks/stripe", req.url), {
    method: "POST",
    headers: { "content-type": "application/json", "stripe-signature": await signStripePayload(payload, secret) },
    body: payload,
  });
  if (!res.ok) return err(`Webhook returned ${res.status}`, 502);
  return json({ ok: true, redirect: `/checkout/success?cs=${encodeURIComponent(row.id)}` });
}
